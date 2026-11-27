import {
  genericComparisonFlip,
  perLanguage,
  testCase,
  type SeedChallenge,
} from "./types";

const pythonReference = String.raw`import re

_LINE = re.compile(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) ([A-Z]+) (\S+) (\d+) (\d+)ms$")


def aggregate_logs(lines):
    if len(lines) <= 0:
        return {}
    buckets = {}
    for line in lines:
        matched = _LINE.fullmatch(line)
        if matched is None:
            continue
        status = matched.group(4)
        latency = int(matched.group(5))
        if status not in buckets:
            buckets[status] = {"count": 0, "sum_ms": 0}
        buckets[status]["count"] += 1
        buckets[status]["sum_ms"] += latency
    result = {}
    for status, bucket in buckets.items():
        x = bucket["sum_ms"] / bucket["count"]
        result[status] = {"count": bucket["count"], "avgLatencyMs": round(x, 1)}
    return result
`;

const javascriptReference = String.raw`function aggregateLogs(lines) {
  if (lines.length <= 0) return {};
  const lineRe = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z) ([A-Z]+) (\S+) (\d+) (\d+)ms$/;
  const buckets = new Map();
  for (const line of lines) {
    const matched = lineRe.exec(line);
    if (matched === null) continue;
    const status = matched[4];
    const latency = Number(matched[5]);
    if (!buckets.has(status)) {
      buckets.set(status, { count: 0, sumMs: 0 });
    }
    const bucket = buckets.get(status);
    bucket.count += 1;
    bucket.sumMs += latency;
  }
  const result = {};
  for (const [status, bucket] of buckets) {
    const x = bucket.sumMs / bucket.count;
    result[status] = { count: bucket.count, avgLatencyMs: Math.round(x * 10) / 10 };
  }
  return result;
}
`;

function logLine(
  second: number,
  method: string,
  path: string,
  status: string | number,
  latency: string,
): string {
  const stamp = `2026-03-01T10:00:${String(second).padStart(2, "0")}Z`;
  return `${stamp} ${method} ${path} ${status} ${latency}`;
}

const statementMd = `# Log status aggregation

## Overview

Aggregate HTTP access-log lines by status code. Each group reports how many requests returned that status and the average latency in milliseconds, rounded to 1 decimal place.

## Function signature

Python:

\`\`\`python
def aggregate_logs(lines: list[str]) -> dict:
\`\`\`

JavaScript:

\`\`\`javascript
function aggregateLogs(lines)
\`\`\`

## Input

\`lines\` is an array of strings. A valid line has five single-space-separated fields:

\`YYYY-MM-DDTHH:MM:SSZ METHOD path status latencyMs\`

- Timestamp is UTC with a \`Z\` suffix and no fractional seconds, for example \`2026-03-01T10:00:00Z\`.
- \`METHOD\` is one or more uppercase ASCII letters (\`GET\`, \`POST\`, \`PUT\`, \`PATCH\`, \`DELETE\`).
- \`path\` is one non-whitespace token. It may include a query string.
- \`status\` is an unsigned integer. The result object uses that integer's decimal text as the key.
- \`latencyMs\` is an unsigned integer immediately followed by lowercase \`ms\`, for example \`123ms\`.

## Output

Return an object keyed by status code. Each value is \`{ "count": number, "avgLatencyMs": number }\`.

- \`count\` is the number of valid lines with that status.
- \`avgLatencyMs\` is the arithmetic mean of those latencies, rounded to 1 decimal place.
- Key order does not matter.
- An empty \`lines\` array returns \`{}\`.

## Rules

Skip a line that does not match the format. That includes missing fields, a non-numeric status, a latency that is not an integer, and a latency that does not end in \`ms\`. Skipped lines do not create a status key and do not affect averages. Zero is a valid latency.

## Examples

Example 1. Two status codes.

Input:

\`\`\`text
2026-03-01T10:00:00Z GET /api/users 200 100ms
2026-03-01T10:00:01Z GET /api/users 200 200ms
2026-03-01T10:00:02Z POST /api/users 500 50ms
\`\`\`

Output:

\`\`\`json
{
  "200": { "count": 2, "avgLatencyMs": 150 },
  "500": { "count": 1, "avgLatencyMs": 50 }
}
\`\`\`

Example 2. Rounding to one decimal. Latencies 10, 10, and 11 average to 10.333..., which rounds to 10.3.

Input:

\`\`\`text
2026-03-01T10:00:00Z GET /api/search 200 10ms
2026-03-01T10:00:01Z POST /api/search 200 10ms
2026-03-01T10:00:02Z PUT /api/search 200 11ms
\`\`\`

Output:

\`\`\`json
{ "200": { "count": 3, "avgLatencyMs": 10.3 } }
\`\`\`

## Edge cases

- \`[]\` returns \`{}\`.
- \`not a log line\`, \`2026-03-01T10:00:00Z GET /api/users abc 100ms\`, \`2026-03-01T10:00:00Z GET /api/users 200 100\`, and \`GET /api/users 200 100ms\` are skipped.
- \`0ms\` counts as latency 0.
- \`/api/users?active=true\` and \`/api/orders/9?x=1&y=2\` are paths. The query string does not change the grouping key.
- Several lines with the same status accumulate one count and one average.
`;

export const logStatusAggregation: SeedChallenge = {
  title: "Log status aggregation",
  slug: "log-status-aggregation",
  statementMd,
  difficulty: "medium",
  languages: ["python", "javascript"],
  timeLimitMin: 25,
  tokenBudget: 12000,
  functionSignature: {
    python: "aggregate_logs",
    javascript: "aggregateLogs",
  },
  isPublished: true,
  testCases: [
    testCase(0, "basic_two_codes", [
      [
        logLine(0, "GET", "/api/users", 200, "100ms"),
        logLine(1, "GET", "/api/users", 200, "200ms"),
        logLine(2, "POST", "/api/users", 500, "50ms"),
      ],
    ], {
      "200": { count: 2, avgLatencyMs: 150 },
      "500": { count: 1, avgLatencyMs: 50 },
    }),
    testCase(1, "single_line", [
      [logLine(0, "GET", "/health", 204, "8ms")],
    ], {
      "204": { count: 1, avgLatencyMs: 8 },
    }),
    testCase(2, "empty_input", [[]], {}),
    testCase(3, "malformed_lines_skipped", [
      [
        logLine(0, "GET", "/api/users", 200, "100ms"),
        "not a log line",
        logLine(1, "GET", "/api/users", "abc", "100ms"),
        logLine(2, "GET", "/api/users", 200, "100"),
        "2026-03-01T10:00:03Z GET /api/users 201",
        "GET /api/users 200 100ms",
        logLine(4, "PUT", "/api/orders", 201, "40ms"),
      ],
    ], {
      "200": { count: 1, avgLatencyMs: 100 },
      "201": { count: 1, avgLatencyMs: 40 },
    }),
    testCase(4, "rounding_to_one_decimal", [
      [
        logLine(0, "GET", "/api/search", 200, "10ms"),
        logLine(1, "POST", "/api/search", 200, "10ms"),
        logLine(2, "PUT", "/api/search", 200, "11ms"),
      ],
    ], {
      "200": { count: 3, avgLatencyMs: 10.3 },
    }),
    testCase(5, "same_code_many_lines", [
      [10, 20, 30, 40, 50].map((latency, index) =>
        logLine(index, "GET", "/missing", 404, `${latency}ms`),
      ),
    ], {
      "404": { count: 5, avgLatencyMs: 30 },
    }),
    testCase(6, "latency_zero", [
      [
        logLine(0, "GET", "/api/users", 200, "0ms"),
        logLine(1, "DELETE", "/api/users", 200, "0ms"),
      ],
    ], {
      "200": { count: 2, avgLatencyMs: 0 },
    }),
    testCase(7, "mixed_methods_and_paths_with_query_strings", [
      [
        logLine(0, "GET", "/api/users?active=true", 200, "10ms"),
        logLine(1, "POST", "/api/users?active=true", 201, "20ms"),
        logLine(2, "PUT", "/api/users/1?verbose=1", 200, "30ms"),
        logLine(3, "PATCH", "/api/orders/9?x=1&y=2", 404, "40ms"),
        logLine(4, "DELETE", "/api/orders/9", 204, "15ms"),
      ],
    ], {
      "200": { count: 2, avgLatencyMs: 20 },
      "201": { count: 1, avgLatencyMs: 20 },
      "204": { count: 1, avgLatencyMs: 15 },
      "404": { count: 1, avgLatencyMs: 40 },
    }),
  ],
  referenceSolutions: [
    { language: "python", code: pythonReference },
    { language: "javascript", code: javascriptReference },
  ],
  bugTemplates: [
    ...perLanguage(
      "skip_rounding",
      "Skip latency rounding",
      "Rounds average latency to 2 decimal places instead of 1.",
      (language) =>
        language === "python"
          ? {
              type: "regex_replace",
              pattern: "round\\(x, 1\\)",
              flags: "",
              replacement: "round(x, 2)",
              occurrence: 1,
            }
          : {
              type: "regex_replace",
              pattern: "Math\\.round\\(x \\* 10\\) / 10",
              flags: "",
              replacement: "Math.round(x * 100) / 100",
              occurrence: 1,
            },
      ["rounding_to_one_decimal"],
      ["round", "decimal", "avgLatency", "latency"],
    ),
    ...perLanguage(
      "count_off_by_one",
      "Count starts at one",
      "Initializes each status count at 1 instead of 0.",
      (language) =>
        language === "python"
          ? {
              type: "constant_shift",
              pattern: 'count": (\\d+)',
              delta: 1,
              occurrence: 1,
            }
          : {
              type: "constant_shift",
              pattern: "count: (\\d+)",
              delta: 1,
              occurrence: 1,
            },
      ["basic_two_codes", "single_line", "same_code_many_lines"],
      ["count", "initial", "zero"],
    ),
    ...genericComparisonFlip(),
  ],
};
