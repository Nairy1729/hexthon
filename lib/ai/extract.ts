export type CodeLanguage = "python" | "javascript";

type Block = { tag: string; code: string; closed: boolean };

const LANGUAGE_TAGS: Record<CodeLanguage, readonly string[]> = {
  python: ["python", "py", "python3"],
  javascript: ["javascript", "js", "node"],
};

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let current: { tag: string; lines: string[] } | null = null;
  for (const line of text.split(/\r?\n/)) {
    const fence = /^\s*```(.*)$/.exec(line);
    if (fence) {
      const info = (fence[1] ?? "").trim();
      if (current === null) {
        current = { tag: (info.split(/\s+/)[0] ?? "").toLowerCase(), lines: [] };
        continue;
      }
      if (info === "") {
        blocks.push({
          tag: current.tag,
          code: current.lines.join("\n"),
          closed: true,
        });
        current = null;
        continue;
      }
    }
    if (current) current.lines.push(line);
  }
  if (current) {
    blocks.push({
      tag: current.tag,
      code: current.lines.join("\n"),
      closed: false,
    });
  }
  return blocks;
}

function lastMatching(
  blocks: Block[],
  predicate: (block: Block) => boolean,
): Block | undefined {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (block && predicate(block)) return block;
  }
  return undefined;
}

/**
 * Returns the last fenced block tagged for the language, falling back to the
 * last fenced block of any tag. Returns null when the text has no fence.
 */
export function extractCode(
  responseText: string,
  language: CodeLanguage,
): string | null {
  const blocks = parseBlocks(responseText).filter(
    (block) => block.code.trim().length > 0,
  );
  if (blocks.length === 0) return null;
  const tags = LANGUAGE_TAGS[language];
  const tagged = lastMatching(blocks, (block) => tags.includes(block.tag));
  const chosen = tagged ?? blocks[blocks.length - 1];
  return chosen ? chosen.code.trim() : null;
}

export type SplitResponse = {
  explanation: string;
  code: string | null;
  codeInProgress: boolean;
};

/**
 * Splits a model response into prose and code for display. Works on partial
 * text: an unclosed trailing fence reports `codeInProgress`.
 */
export function splitResponse(
  responseText: string,
  language: CodeLanguage,
): SplitResponse {
  const prose: string[] = [];
  let inBlock = false;
  for (const line of responseText.split(/\r?\n/)) {
    if (/^\s*```(.*)$/.test(line)) {
      const info = line.replace(/^\s*```/, "").trim();
      if (!inBlock) {
        inBlock = true;
        continue;
      }
      if (info === "") {
        inBlock = false;
        continue;
      }
    }
    if (!inBlock) prose.push(line);
  }
  return {
    explanation: prose.join("\n").trim(),
    code: extractCode(responseText, language),
    codeInProgress: inBlock,
  };
}

/**
 * Replaces every fenced code block, fences included, with `replacement`. An
 * unclosed trailing block is replaced too. Prose is kept as written.
 */
export function redactCodeBlocks(text: string, replacement: string): string {
  const out: string[] = [];
  let inBlock = false;
  for (const line of text.split(/\r?\n/)) {
    const fence = /^\s*```(.*)$/.exec(line);
    if (fence) {
      const info = (fence[1] ?? "").trim();
      if (!inBlock) {
        inBlock = true;
        out.push(replacement);
        continue;
      }
      if (info === "") {
        inBlock = false;
        continue;
      }
    }
    if (!inBlock) out.push(line);
  }
  return out.join("\n");
}
