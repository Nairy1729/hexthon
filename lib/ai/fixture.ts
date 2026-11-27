import { applyTransform } from "@/lib/bugs/transform";
import { getMockSource } from "@/lib/session/queries";
import type { MockFixture } from "./mock";

const GENERIC_BUG_KEY = "generic_comparison_flip";

/**
 * Builds the MOCK_AI fixture for a challenge and language: the reference
 * solution, plus the reference with the first non-generic bug template applied.
 */
export async function loadMockFixture(
  challengeId: string,
  language: "python" | "javascript",
): Promise<MockFixture | null> {
  const source = await getMockSource(challengeId, language);
  if (!source.referenceCode) return null;
  const template = source.bugTemplates.find(
    (candidate) => candidate.key !== GENERIC_BUG_KEY,
  );
  let buggyCode: string | null = null;
  if (template) {
    const result = applyTransform(source.referenceCode, template.transform);
    if (result.applied) buggyCode = result.code;
  }
  return { language, cleanCode: source.referenceCode, buggyCode };
}
