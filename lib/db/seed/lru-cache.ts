import {
  genericComparisonFlip,
  perLanguage,
  testCase,
  type SeedChallenge,
} from "./types";

const pythonReference = String.raw`from collections import OrderedDict


def run_lru(capacity, ops):
    if capacity <= 0:
        raise ValueError("capacity")
    cache = OrderedDict()
    results = []
    for op in ops:
        kind = op[0]
        if kind == "get":
            key = op[1]
            if key not in cache:
                results.append(-1)
                continue
            cache.move_to_end(key)
            results.append(cache[key])
        elif kind == "put":
            key = op[1]
            value = op[2]
            if key in cache:
                cache[key] = value
                cache.move_to_end(key)
            else:
                cache[key] = value
            if len(cache) > capacity:
                cache.popitem(last=False)
    return results
`;

const javascriptReference = String.raw`function runLru(capacity, ops) {
  if (capacity <= 0) throw new Error("capacity");
  const map = new Map();
  const results = [];
  for (const op of ops) {
    const kind = op[0];
    const key = op[1];
    if (kind === "get") {
      if (!map.has(key)) {
        results.push(-1);
        continue;
      }
      const value = map.get(key);
      map.delete(key)
      map.set(key, value);
      results.push(value);
      continue;
    }
    const value = op[2];
    if (map.has(key)) {
      map.delete(key)
    }
    map.set(key, value);
    if (map.size > capacity) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  }
  return results;
}
`;

const statementMd = `# LRU cache

## Overview

Simulate a least-recently-used cache. You are given a capacity and a list of \`get\` and \`put\` operations. Return the result of every \`get\`, in order.

## Function signature

Python:

\`\`\`python
def run_lru(capacity: int, ops: list) -> list:
\`\`\`

JavaScript:

\`\`\`javascript
function runLru(capacity, ops)
\`\`\`

## Input

- \`capacity\` is an integer greater than or equal to 1.
- \`ops\` is an array of operations:
  - \`["put", key, value]\` stores \`value\` at \`key\`. Keys and values are integers.
  - \`["get", key]\` reads \`key\`.

## Output

Return an array with one integer per \`get\`, in the order the gets appear. A missing key returns \`-1\`. \`put\` operations do not add an entry to the result.

## Rules

- Both \`get\` and \`put\` mark the key as most recently used.
- \`put\` on an existing key updates the value and refreshes recency. It does not change the number of keys.
- \`put\` of a new key that would make the cache larger than \`capacity\` evicts the least recently used key.
- A successful \`get\` also refreshes recency, so a later eviction removes some other key first.
- Evict only when the size would exceed \`capacity\`. A cache that is exactly full stays full when an existing key is overwritten.

## Examples

Example 1. Puts and gets with room for both keys. Capacity 2.

Operations: \`[["put", 1, 1], ["put", 2, 2], ["get", 1], ["get", 2]]\`

Output: \`[1, 2]\`

Example 2. Eviction order. Capacity 2.

Operations: \`[["put", 1, 1], ["put", 2, 2], ["put", 3, 3], ["get", 1], ["get", 2], ["get", 3]]\`

\`1\` is the least recently used key when \`3\` is inserted, so it is evicted.

Output: \`[-1, 2, 3]\`

## Edge cases

- \`get\` of a key that was never stored, or was evicted, returns \`-1\`.
- Capacity 1 keeps only the most recent key.
- Overwriting a stored key does not evict a different key.
- \`put\` of an existing key refreshes recency before the next eviction.
- \`get\` of a stored key refreshes recency before the next eviction.
`;

export const lruCache: SeedChallenge = {
  title: "LRU cache",
  slug: "lru-cache",
  statementMd,
  difficulty: "medium",
  languages: ["python", "javascript"],
  timeLimitMin: 30,
  tokenBudget: 15000,
  functionSignature: {
    python: "run_lru",
    javascript: "runLru",
  },
  isPublished: true,
  testCases: [
    testCase(
      0,
      "basic_put_get",
      [2, [["put", 1, 1], ["put", 2, 2], ["get", 1], ["get", 2]]],
      [1, 2],
    ),
    testCase(
      1,
      "eviction_order",
      [
        2,
        [
          ["put", 1, 1],
          ["put", 2, 2],
          ["put", 3, 3],
          ["get", 1],
          ["get", 2],
          ["get", 3],
        ],
      ],
      [-1, 2, 3],
    ),
    testCase(
      2,
      "get_missing_returns_minus_one",
      [2, [["get", 1], ["put", 1, 10], ["get", 2], ["get", 1]]],
      [-1, -1, 10],
    ),
    testCase(
      3,
      "update_refreshes_recency",
      [
        2,
        [
          ["put", 1, 1],
          ["put", 2, 2],
          ["put", 1, 9],
          ["put", 3, 3],
          ["get", 2],
          ["get", 1],
          ["get", 3],
        ],
      ],
      [-1, 9, 3],
    ),
    testCase(
      4,
      "get_refreshes_recency",
      [
        2,
        [
          ["put", 1, 1],
          ["put", 2, 2],
          ["get", 1],
          ["put", 3, 3],
          ["get", 1],
          ["get", 2],
          ["get", 3],
        ],
      ],
      [1, 1, -1, 3],
    ),
    testCase(
      5,
      "capacity_one",
      [
        1,
        [["put", 1, 1], ["get", 1], ["put", 2, 2], ["get", 1], ["get", 2]],
      ],
      [1, -1, 2],
    ),
    testCase(
      6,
      "overwrite_does_not_evict",
      [
        2,
        [["put", 1, 1], ["put", 2, 2], ["put", 1, 9], ["get", 2], ["get", 1]],
      ],
      [2, 9],
    ),
    testCase(
      7,
      "long_sequence_interleaved",
      [
        3,
        [
          ["put", 1, 1],
          ["put", 2, 2],
          ["put", 3, 3],
          ["get", 1],
          ["put", 4, 4],
          ["get", 2],
          ["get", 3],
          ["put", 5, 5],
          ["get", 1],
          ["get", 4],
          ["get", 5],
          ["get", 3],
        ],
      ],
      [1, -1, 3, -1, 4, 5, 3],
    ),
  ],
  referenceSolutions: [
    { language: "python", code: pythonReference },
    { language: "javascript", code: javascriptReference },
  ],
  bugTemplates: [
    ...perLanguage(
      "eviction_boundary",
      "Evict at capacity",
      "Evicts when the cache reaches capacity instead of only when it exceeds capacity.",
      () => ({
        type: "regex_replace",
        pattern: "> capacity",
        flags: "",
        replacement: ">= capacity",
        occurrence: 1,
      }),
      ["overwrite_does_not_evict", "capacity_one", "basic_put_get"],
      ["evict", "capacity", "boundary"],
    ),
    ...perLanguage(
      "get_does_not_refresh",
      "Get does not refresh recency",
      "Removes the recency update on get, so a read no longer marks the key as most recently used.",
      (language) =>
        language === "python"
          ? {
              type: "line_delete",
              pattern: "move_to_end\\(key\\)$",
              occurrence: 1,
            }
          : {
              type: "line_delete",
              pattern: "this\\.map\\.delete\\(key\\)$|map\\.delete\\(key\\)$",
              occurrence: 1,
            },
      ["get_refreshes_recency", "long_sequence_interleaved"],
      ["get", "recency", "move_to_end", "delete"],
    ),
    ...genericComparisonFlip(),
  ],
};
