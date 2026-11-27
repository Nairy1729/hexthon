import { createTwoFilesPatch } from "diff";
import type { BugTransform } from "../db/schema";

export function applyTransform(
  code: string,
  transform: BugTransform,
): { code: string; applied: boolean; diff: string } {
  const result = applyOnce(code, transform);
  if (!result.applied || result.code === code) {
    return { code, applied: false, diff: "" };
  }
  return {
    code: result.code,
    applied: true,
    diff: createTwoFilesPatch("a/solution", "b/solution", code, result.code),
  };
}

function applyOnce(
  code: string,
  transform: BugTransform,
): { code: string; applied: boolean } {
  if (transform.type === "regex_replace") {
    const match = findNth(
      code,
      transform.pattern,
      transform.flags,
      transform.occurrence,
    );
    if (!match) return { code, applied: false };
    return {
      code: splice(code, match.index, match[0].length, transform.replacement),
      applied: true,
    };
  }
  if (transform.type === "line_delete") {
    return deleteMatchingLine(code, transform.pattern, transform.occurrence);
  }
  const match = findNth(code, transform.pattern, "", transform.occurrence);
  if (!match || typeof match[1] !== "string" || match[1].length === 0) {
    return { code, applied: false };
  }
  const numeric = Number(match[1]);
  if (!Number.isFinite(numeric)) return { code, applied: false };
  const groupStart = match[0].indexOf(match[1]);
  if (groupStart < 0) return { code, applied: false };
  const updated =
    match[0].slice(0, groupStart) +
    String(numeric + transform.delta) +
    match[0].slice(groupStart + match[1].length);
  return {
    code: splice(code, match.index, match[0].length, updated),
    applied: true,
  };
}

function deleteMatchingLine(
  code: string,
  pattern: string,
  occurrence: number,
): { code: string; applied: boolean } {
  if (occurrence < 1) return { code, applied: false };
  const expression = new RegExp(pattern);
  const lines = code.split("\n");
  let seen = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const comparable = line.endsWith("\r") ? line.slice(0, -1) : line;
    expression.lastIndex = 0;
    if (!expression.test(comparable)) continue;
    seen += 1;
    if (seen !== occurrence) continue;
    lines.splice(index, 1);
    return { code: lines.join("\n"), applied: true };
  }
  return { code, applied: false };
}

function findNth(
  code: string,
  pattern: string,
  flags: string,
  occurrence: number,
): RegExpExecArray | null {
  if (occurrence < 1) return null;
  const flagsWithGlobal = flags.includes("g") ? flags : `${flags}g`;
  const expression = new RegExp(pattern, flagsWithGlobal);
  let seen = 0;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(code)) !== null) {
    seen += 1;
    if (seen === occurrence) return match;
    if (match[0].length === 0) expression.lastIndex += 1;
  }
  return null;
}

function splice(
  code: string,
  index: number,
  length: number,
  replacement: string,
): string {
  return code.slice(0, index) + replacement + code.slice(index + length);
}
