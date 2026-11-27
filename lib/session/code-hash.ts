/**
 * SHA-256 of the code as lowercase hex, the same value the server stores as
 * `codeHash` for a run. Returns null where Web Crypto is unavailable (an
 * insecure origin), so callers can treat the comparison as unknown.
 */
export async function sha256Hex(text: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** True when the latest run was of different code than the editor holds now. */
export function isRunStale(
  latestRunHash: string | null,
  editorHash: string | null,
): boolean {
  if (latestRunHash === null) return true;
  if (editorHash === null) return true;
  return latestRunHash !== editorHash;
}
