import { describe, expect, it } from "vitest";
import { createRunQueue, RunInProgressError, RunTimeoutError } from "./queue";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("run queue", () => {
  it("never exceeds the configured concurrency", async () => {
    const queue = createRunQueue({ concurrency: 2 });
    let running = 0;
    let peak = 0;
    const gates = Array.from({ length: 5 }, () => deferred());
    const jobs = gates.map((gate, index) =>
      queue.enqueueRun(`s${index}`, async () => {
        running += 1;
        peak = Math.max(peak, running);
        await gate.promise;
        running -= 1;
        return index;
      }),
    );
    await tick();
    expect(running).toBe(2);
    for (const gate of gates) {
      gate.resolve();
      await tick();
    }
    expect(await Promise.all(jobs)).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
  });

  it("rejects a second run for the same session immediately", async () => {
    const queue = createRunQueue({ concurrency: 2 });
    const gate = deferred();
    const first = queue.enqueueRun("s1", async () => {
      await gate.promise;
      return "first";
    });
    await expect(queue.enqueueRun("s1", async () => "second")).rejects.toMatchObject({
      code: "run_in_progress",
    });
    await expect(queue.enqueueRun("s1", async () => "third")).rejects.toBeInstanceOf(
      RunInProgressError,
    );
    gate.resolve();
    expect(await first).toBe("first");
    // The lock is released once the run settles.
    expect(await queue.enqueueRun("s1", async () => "again")).toBe("again");
  });

  it("locks sessions while queued, not only while running", async () => {
    const queue = createRunQueue({ concurrency: 1 });
    const gate = deferred();
    const a = queue.enqueueRun("a", () => gate.promise);
    const b = queue.enqueueRun("b", async () => "b");
    await tick();
    await expect(queue.enqueueRun("b", async () => "b2")).rejects.toMatchObject({
      code: "run_in_progress",
    });
    gate.resolve();
    await a;
    expect(await b).toBe("b");
  });

  it("releases the lock when a job throws", async () => {
    const queue = createRunQueue({ concurrency: 1 });
    await expect(
      queue.enqueueRun("s1", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await queue.enqueueRun("s1", async () => "ok")).toBe("ok");
  });

  it("reports pending, size, and concurrency", async () => {
    const queue = createRunQueue({ concurrency: 2 });
    expect(queue.getQueueStats()).toEqual({ pending: 0, size: 0, concurrency: 2 });
    const gates = [deferred(), deferred(), deferred()];
    const jobs = gates.map((gate, index) => queue.enqueueRun(`s${index}`, () => gate.promise));
    await tick();
    expect(queue.getQueueStats()).toEqual({ pending: 2, size: 1, concurrency: 2 });
    gates[0]?.resolve();
    await tick();
    expect(queue.getQueueStats()).toEqual({ pending: 2, size: 0, concurrency: 2 });
    gates[1]?.resolve();
    gates[2]?.resolve();
    await Promise.all(jobs);
    expect(queue.getQueueStats()).toEqual({ pending: 0, size: 0, concurrency: 2 });
  });

  it("rejects with RunTimeoutError when a job exceeds its time limit", async () => {
    const queue = createRunQueue({ concurrency: 1, timeoutMs: 30 });
    const never = deferred();
    await expect(queue.enqueueRun("s1", () => never.promise)).rejects.toBeInstanceOf(
      RunTimeoutError,
    );
    expect(queue.getQueueStats().pending).toBe(0);
    expect(await queue.enqueueRun("s1", async () => "ok")).toBe("ok");
    never.resolve();
  });
});
