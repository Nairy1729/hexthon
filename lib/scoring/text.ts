/** Rounds half up. The epsilon keeps 2.4999999999 style float noise from rounding down. */
export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5 + 1e-9);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** One decimal place, e.g. `3.5`. */
export function oneDecimal(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Lowercase alphanumeric words. */
export function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function wordSet(text: string): Set<string> {
  return new Set(words(text));
}

/** Jaccard similarity of two word sets, 0 to 1. Two empty sets are not similar. */
export function jaccard(a: string, b: string): number {
  const left = wordSet(a);
  const right = wordSet(b);
  if (left.size === 0 && right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

export function ngrams(list: string[], size: number): Set<string> {
  const grams = new Set<string>();
  for (let index = 0; index + size <= list.length; index += 1) {
    grams.add(list.slice(index, index + size).join(" "));
  }
  return grams;
}

/**
 * The share of the reference text's word 3-grams that also appear in `text`.
 * 1 means every phrase of the reference was pasted.
 */
export function ngramCoverage(text: string, reference: string, size = 3): number {
  const referenceGrams = ngrams(words(reference), size);
  if (referenceGrams.size === 0) return 0;
  const textGrams = ngrams(words(text), size);
  let shared = 0;
  for (const gram of referenceGrams) if (textGrams.has(gram)) shared += 1;
  return shared / referenceGrams.size;
}

/**
 * True when `term` appears in `text` at the start of a word, so "round"
 * matches "rounding" but not "background". A term that starts with a symbol
 * (such as `<=`) matches anywhere. Case-insensitive.
 */
export function matchesWordStart(text: string, term: string): boolean {
  const trimmed = term.trim();
  if (trimmed === "") return false;
  const body = escapeRegExp(trimmed).replace(/\s+/g, "\\s+");
  if (/^[a-z0-9]/i.test(trimmed)) {
    return new RegExp(`(?<![a-z0-9])${body}`, "i").test(text);
  }
  return new RegExp(body, "i").test(text);
}

/**
 * The lines of `text` that are not copied from `reference`: a line is dropped
 * when at least `threshold` of its word 3-grams occur in the reference. Lines
 * under 3 words are dropped when every word occurs in the reference.
 */
export function novelText(text: string, reference: string, threshold = 0.6): string {
  const referenceGrams = ngrams(words(reference), 3);
  const referenceWords = wordSet(reference);
  const kept = text.split(/\n+/).filter((line) => {
    const lineWords = words(line);
    if (lineWords.length === 0) return false;
    if (lineWords.length < 3) return !lineWords.every((word) => referenceWords.has(word));
    const grams = ngrams(lineWords, 3);
    let shared = 0;
    for (const gram of grams) if (referenceGrams.has(gram)) shared += 1;
    return shared / grams.size < threshold;
  });
  return kept.join("\n");
}

/** Collapses sorted positive integers into ranges: `[1, 2, 3, 5]` becomes `"1-3, 5"`. */
export function formatRanges(numbers: number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    const start = sorted[index] as number;
    let end = start;
    while (index + 1 < sorted.length && (sorted[index + 1] as number) === end + 1) {
      index += 1;
      end = sorted[index] as number;
    }
    parts.push(start === end ? `${start}` : `${start}-${end}`);
    index += 1;
  }
  return parts.join(", ");
}

/**
 * Names which prompts out of `total` satisfy something, in prose:
 * `all 4 prompts`, `no prompt`, `prompt 2`, `prompts 2-4`. `indices` are 1-based.
 */
export function whichPrompts(indices: number[], total: number): string {
  const unique = [...new Set(indices)];
  if (unique.length === 0) return "no prompt";
  if (total === 1) return "the only prompt";
  if (unique.length === total) return `all ${total} prompts`;
  return `${unique.length === 1 ? "prompt" : "prompts"} ${formatRanges(unique)}`;
}

/** Joins names: `a`, `a and b`, `a, b, and c`. */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}
