import {
  genericComparisonFlip,
  perLanguage,
  testCase,
  type SeedChallenge,
} from "./types";

const pythonReference = String.raw`def merge_intervals(intervals):
    ordered = []
    for pair in intervals:
        start = pair[0]
        end = pair[1]
        ordered.append([start, end])
    ordered = sorted(ordered, key=lambda pair: pair[0])
    merged = []
    for start, end in ordered:
        if not merged:
            merged.append([start, end])
            continue
        last = merged[-1]
        if start <= last[1]:
            if end > last[1]:
                last[1] = end
        else:
            merged.append([start, end])
    return merged
`;

const javascriptReference = String.raw`function mergeIntervals(intervals) {
  const ordered = [];
  for (const pair of intervals) {
    const start = pair[0];
    const end = pair[1];
    ordered.push([start, end]);
  }
  ordered.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const pair of ordered) {
    const start = pair[0];
    const end = pair[1];
    if (merged.length === 0) {
      merged.push([start, end]);
      continue;
    }
    const last = merged[merged.length - 1];
    if (start <= last[1]) {
      if (end > last[1]) {
        last[1] = end;
      }
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}
`;

const statementMd = `# Merge intervals

## Overview

Merge overlapping and touching intervals. The input is unsorted and may be empty. Return the merged intervals sorted by start.

## Function signature

Python:

\`\`\`python
def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:
\`\`\`

JavaScript:

\`\`\`javascript
function mergeIntervals(intervals)
\`\`\`

## Input

\`intervals\` is an array of \`[start, end]\` integer pairs. Each pair satisfies \`start <= end\`. The array may be unsorted and may be empty. A single-point interval has \`start == end\`. Starts and ends may be negative.

## Output

Return an array of merged \`[start, end]\` pairs, sorted by ascending start. Overlapping intervals and intervals that only touch at an endpoint become one interval from the smallest start to the largest end.

## Rules

- Sort before merging. Input order is not the merge order.
- Two intervals merge when the next start is less than or equal to the current end. \`[1, 3]\` and \`[3, 5]\` merge into \`[1, 5]\`.
- A later interval that sits completely inside an earlier one does not extend the end.
- An empty input returns an empty array.
- One interval is returned unchanged, including a single-point interval.

## Examples

Example 1. Overlaps, plus a gap.

Input: \`[[1, 3], [2, 6], [8, 10], [15, 18]]\`

Output: \`[[1, 6], [8, 10], [15, 18]]\`

Example 2. Touching endpoints merge.

Input: \`[[1, 3], [3, 5]]\`

Output: \`[[1, 5]]\`

## Edge cases

- \`[]\` returns \`[]\`.
- Unsorted input is still merged by start, for example \`[[8, 10], [1, 3], [2, 6]]\` returns \`[[1, 6], [8, 10]]\`.
- A nested interval does not split the outer one: \`[[1, 10], [2, 3], [4, 6]]\` returns \`[[1, 10]]\`.
- \`[[4, 4]]\` returns \`[[4, 4]]\`.
- Negative endpoints are valid: \`[[-10, -3], [-4, 0]]\` returns \`[[-10, 0]]\`.
- A chain of touching intervals collapses into one interval.
`;

export const mergeIntervals: SeedChallenge = {
  title: "Merge intervals",
  slug: "merge-intervals",
  statementMd,
  difficulty: "easy",
  languages: ["python", "javascript"],
  timeLimitMin: 20,
  tokenBudget: 10000,
  functionSignature: {
    python: "merge_intervals",
    javascript: "mergeIntervals",
  },
  isPublished: true,
  testCases: [
    testCase(
      0,
      "basic_overlap",
      [[[1, 3], [2, 6], [8, 10], [15, 18]]],
      [[1, 6], [8, 10], [15, 18]],
    ),
    testCase(
      1,
      "unsorted_input",
      [[[8, 10], [1, 3], [15, 18], [2, 6]]],
      [[1, 6], [8, 10], [15, 18]],
    ),
    testCase(2, "empty_input", [[]], []),
    testCase(
      3,
      "touching_intervals_merge",
      [[[1, 3], [3, 5], [5, 7]]],
      [[1, 7]],
    ),
    testCase(
      4,
      "nested_intervals",
      [[[1, 10], [2, 3], [4, 6], [5, 8]]],
      [[1, 10]],
    ),
    testCase(5, "single_interval", [[[4, 4]]], [[4, 4]]),
    testCase(
      6,
      "negative_numbers",
      [[[-10, -3], [-4, 0], [1, 2], [-2, -1]]],
      [[-10, 0], [1, 2]],
    ),
    testCase(
      7,
      "many_intervals_chain",
      [[[5, 7], [1, 3], [10, 12], [3, 5], [0, 1], [11, 15], [20, 21], [8, 9]]],
      [
        [0, 7],
        [8, 9],
        [10, 15],
        [20, 21],
      ],
    ),
  ],
  referenceSolutions: [
    { language: "python", code: pythonReference },
    { language: "javascript", code: javascriptReference },
  ],
  bugTemplates: [
    ...perLanguage(
      "touching_not_merged",
      "Touching intervals stay split",
      "Replaces the first <= merge check with <, so intervals that only touch are not merged.",
      () => ({
        type: "regex_replace",
        pattern: "<=",
        flags: "",
        replacement: "<",
        occurrence: 1,
      }),
      ["touching_intervals_merge"],
      ["touching", "equal", "<="],
    ),
    ...perLanguage(
      "no_sort",
      "Intervals are not sorted",
      "Removes the sort, so intervals are merged in input order.",
      () => ({
        type: "line_delete",
        pattern: "\\.sort\\(|sorted\\(",
        occurrence: 1,
      }),
      ["unsorted_input", "many_intervals_chain"],
      ["sort", "order", "unsorted"],
    ),
    ...genericComparisonFlip(),
  ],
};
