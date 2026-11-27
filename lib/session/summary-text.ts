/** One line for a list: the first prose paragraph of a challenge statement, markdown stripped, cut at a word. */
export function summaryLine(statementMd: string, max = 120): string {
  const paragraph =
    statementMd
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find((block) => block !== "" && !/^(#|```|[-*]\s|\d+\.\s|\|)/.test(block)) ?? "";
  const plain = paragraph
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*?([^*]+)\*\*?/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max).replace(/\s+\S*$/, "");
  return `${cut}...`;
}