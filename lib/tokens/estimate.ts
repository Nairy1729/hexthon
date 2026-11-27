import { Tiktoken } from "js-tiktoken/lite";
import cl100kBase from "js-tiktoken/ranks/cl100k_base";

export type ChatRole = "system" | "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

/**
 * Per-message framing overhead. OpenAI chat models add about 3 tokens of role
 * and delimiter framing per message plus a 3-token reply primer; Anthropic
 * differs slightly. We use a flat 4 tokens per message and no primer. This is
 * an approximation that errs slightly high and keeps section sums exact. Real
 * providers report actual usage, which the ledger prefers over this estimate.
 */
export const TOKENS_PER_MESSAGE = 4;

const MEMO_LIMIT = 200;
const encoders = new Map<string, Tiktoken>();
const memo = new Map<string, number>();

function getEncoder(model: string): Tiktoken {
  let encoder = encoders.get(model);
  if (!encoder) {
    // Only cl100k_base ranks are bundled. Other model names use it too.
    encoder = new Tiktoken(cl100kBase);
    encoders.set(model, encoder);
  }
  return encoder;
}

/** Counts tokens with js-tiktoken and a 200-entry LRU memo. */
export function countTokens(text: string, model = "cl100k_base"): number {
  if (text.length === 0) return 0;
  const key = `${model}\u0000${text}`;
  const hit = memo.get(key);
  if (hit !== undefined) {
    // Re-insert to mark as most recently used.
    memo.delete(key);
    memo.set(key, hit);
    return hit;
  }
  const value = getEncoder(model).encode(text, [], []).length;
  memo.set(key, value);
  if (memo.size > MEMO_LIMIT) {
    const oldest = memo.keys().next();
    if (!oldest.done) memo.delete(oldest.value);
  }
  return value;
}

/** Content tokens plus 4 tokens of framing for every message. */
export function countMessages(messages: ChatMessage[]): number {
  let total = 0;
  for (const message of messages) {
    total += TOKENS_PER_MESSAGE + countTokens(message.content);
  }
  return total;
}

export function memoSize(): number {
  return memo.size;
}
