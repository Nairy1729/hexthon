import { describe, expect, it } from "vitest";
import { HEAP_WARN_MB, heapStatus, heapUsedMb } from "./heap";

describe("heap", () => {
  it("converts bytes to whole megabytes", () => {
    expect(heapUsedMb(512 * 1024 * 1024)).toBe(512);
    expect(heapUsedMb(1.5 * 1024 * 1024 * 1024)).toBe(1536);
  });

  it("reads the current process when no value is given", () => {
    expect(heapUsedMb()).toBeGreaterThan(0);
  });

  it("warns only above 1.5 GB", () => {
    expect(HEAP_WARN_MB).toBe(1536);
    expect(heapStatus(1536)).toBe("ok");
    expect(heapStatus(1537)).toBe("warn");
    expect(heapStatus(300)).toBe("ok");
  });
});
