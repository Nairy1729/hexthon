import { describe, expect, it } from "vitest";
import { extractCode, redactCodeBlocks, splitResponse } from "./extract";

const fence = "```";

describe("extractCode", () => {
  it("returns the python block", () => {
    const text = `Here you go.\n\n${fence}python\ndef f(x):\n    return x\n${fence}\n`;
    expect(extractCode(text, "python")).toBe("def f(x):\n    return x");
  });

  it("accepts javascript and js tags", () => {
    const long = `${fence}javascript\nfunction a() {}\n${fence}`;
    const short = `${fence}js\nfunction b() {}\n${fence}`;
    expect(extractCode(long, "javascript")).toBe("function a() {}");
    expect(extractCode(short, "javascript")).toBe("function b() {}");
  });

  it("returns the last matching block", () => {
    const text = [
      `${fence}python`,
      "first = 1",
      fence,
      "Revised:",
      `${fence}python`,
      "second = 2",
      fence,
    ].join("\n");
    expect(extractCode(text, "python")).toBe("second = 2");
  });

  it("prefers a tagged block over a later untagged block", () => {
    const text = [
      `${fence}python`,
      "tagged = 1",
      fence,
      fence,
      "untagged = 2",
      fence,
    ].join("\n");
    expect(extractCode(text, "python")).toBe("tagged = 1");
  });

  it("falls back to any fenced block", () => {
    const text = `${fence}\nplain = 1\n${fence}`;
    expect(extractCode(text, "python")).toBe("plain = 1");
    const other = `${fence}ruby\nputs 1\n${fence}`;
    expect(extractCode(other, "javascript")).toBe("puts 1");
  });

  it("returns null when there is no fence", () => {
    expect(extractCode("No code here.", "python")).toBeNull();
  });

  it("trims surrounding blank lines and handles CRLF", () => {
    const text = `${fence}python\r\n\r\nx = 1\r\n\r\n${fence}\r\n`;
    expect(extractCode(text, "python")).toBe("x = 1");
  });

  it("returns an unclosed trailing block when nothing else matches", () => {
    const text = `Cut off.\n${fence}python\ndef f():\n    return 1`;
    expect(extractCode(text, "python")).toBe("def f():\n    return 1");
  });

  it("does not match a tag that only starts with the language name", () => {
    const text = [
      `${fence}javascript`,
      "const a = 1;",
      fence,
      `${fence}jsx`,
      "const b = 2;",
      fence,
    ].join("\n");
    expect(extractCode(text, "javascript")).toBe("const a = 1;");
  });
});

describe("splitResponse", () => {
  it("separates the explanation from the code", () => {
    const text = `It sorts first. Then it merges.\n\n${fence}python\nx = 1\n${fence}`;
    expect(splitResponse(text, "python")).toEqual({
      explanation: "It sorts first. Then it merges.",
      code: "x = 1",
      codeInProgress: false,
    });
  });

  it("reports code in progress for an unclosed fence", () => {
    const result = splitResponse(`Working.\n${fence}python\nx =`, "python");
    expect(result.explanation).toBe("Working.");
    expect(result.codeInProgress).toBe(true);
  });

  it("returns prose only when there is no code", () => {
    expect(splitResponse("Just words.", "python")).toEqual({
      explanation: "Just words.",
      code: null,
      codeInProgress: false,
    });
  });
});

describe("redactCodeBlocks", () => {
  it("replaces each block with the placeholder and keeps the prose", () => {
    const text = `Intro.\n\n${fence}python\nx = 1\n${fence}\n\nMiddle.\n\n${fence}\ny = 2\n${fence}\nEnd.`;
    expect(redactCodeBlocks(text, "[omitted]")).toBe("Intro.\n\n[omitted]\n\nMiddle.\n\n[omitted]\nEnd.");
  });

  it("replaces an unclosed trailing block", () => {
    expect(redactCodeBlocks(`Text\n${fence}js\nlet a = 1;`, "[omitted]")).toBe("Text\n[omitted]");
  });

  it("returns prose unchanged", () => {
    expect(redactCodeBlocks("No code here.", "[omitted]")).toBe("No code here.");
  });
});