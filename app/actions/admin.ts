"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ADMIN_ONLY, denyUnless, type Forbidden } from "@/lib/auth/guard";
import {
  duplicateChallenge,
  enforcePublishGate,
  publishChallenge,
  saveBugTemplates,
  saveDetails,
  saveReference,
  saveRubric,
  saveTests,
  unpublishChallenge,
  type DuplicateResult,
  type PublishResult,
  type SaveResult,
} from "@/lib/admin/mutations";
import {
  bugTemplatesSchema,
  detailsSchema,
  fieldErrors,
  idSchema,
  LANGUAGES,
  referenceSchema,
  rubricSchema,
  testsSchema,
} from "@/lib/admin/schemas";
import { getAdminChallenge, type AdminChallengeDetail } from "@/lib/admin/queries";
import {
  previewTemplate,
  verifyReference,
  type PreviewResult,
  type VerifyResult,
} from "@/lib/admin/verify";

type Invalid = { ok: false; error: "invalid"; fields: Record<string, string> };
type Bad = { ok: false; error: "bad_request" };

function refresh(id?: string): void {
  revalidatePath("/admin/challenges");
  revalidatePath("/candidate");
  if (id) revalidatePath(`/admin/challenges/${id}/edit`);
}

/** A save can leave a published challenge below 8/8; the gate then unpublishes it. */
async function afterSave(challengeId: string, result: { ok: boolean }): Promise<void> {
  if (result.ok) await enforcePublishGate(challengeId);
  refresh(challengeId);
}

async function withId<T>(id: unknown, run: (id: string) => Promise<T>): Promise<T | Bad> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "bad_request" };
  return run(parsed.data);
}

/** Saves the Details tab. `id` is null for a new challenge, which inserts a draft. */
export async function saveDetailsAction(
  id: string | null,
  input: unknown,
): Promise<SaveResult | Forbidden | Invalid | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  if (id === null) {
    const result = await saveDetails(null, parsed.data);
    refresh();
    return result;
  }
  return withId(id, async (challengeId) => {
    const result = await saveDetails(challengeId, parsed.data);
    await afterSave(challengeId, result);
    return result;
  });
}

export async function saveTestsAction(
  id: string,
  input: unknown,
): Promise<SaveResult | Forbidden | Invalid | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = testsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  return withId(id, async (challengeId) => {
    const result = await saveTests(challengeId, parsed.data.tests);
    await afterSave(challengeId, result);
    return result;
  });
}

export async function saveReferenceAction(
  id: string,
  input: unknown,
): Promise<SaveResult | Forbidden | Invalid | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = referenceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  return withId(id, async (challengeId) => {
    const result = await saveReference(challengeId, parsed.data);
    await afterSave(challengeId, result);
    return result;
  });
}

export async function saveBugTemplatesAction(
  id: string,
  input: unknown,
): Promise<SaveResult | Forbidden | Invalid | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = bugTemplatesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  return withId(id, async (challengeId) => {
    const result = await saveBugTemplates(challengeId, parsed.data.templates);
    await afterSave(challengeId, result);
    return result;
  });
}

export async function saveRubricAction(
  id: string,
  input: unknown,
): Promise<SaveResult | Forbidden | Invalid | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const parsed = rubricSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", fields: fieldErrors(parsed.error) };
  return withId(id, async (challengeId) => {
    const result = await saveRubric(challengeId, parsed.data);
    await afterSave(challengeId, result);
    return result;
  });
}

export async function verifyReferenceAction(
  id: string,
  language: string,
): Promise<VerifyResult | Forbidden | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const lang = z.enum(LANGUAGES).safeParse(language);
  if (!lang.success) return { ok: false, error: "bad_request" };
  return withId(id, async (challengeId) => {
    const result = await verifyReference(challengeId, lang.data);
    refresh(challengeId);
    return result;
  });
}

export async function previewTemplateAction(
  id: string,
  templateId: string,
): Promise<PreviewResult | Forbidden | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  const template = idSchema.safeParse(templateId);
  if (!template.success) return { ok: false, error: "bad_request" };
  return withId(id, async (challengeId) => {
    const result = await previewTemplate(challengeId, template.data);
    refresh(challengeId);
    return result;
  });
}

export async function setPublishedAction(
  id: string,
  published: boolean,
): Promise<PublishResult | Forbidden | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  return withId(id, async (challengeId) => {
    const result = published
      ? await publishChallenge(challengeId)
      : await unpublishChallenge(challengeId);
    refresh(challengeId);
    return result;
  });
}

export async function duplicateChallengeAction(
  id: string,
): Promise<DuplicateResult | Forbidden | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  return withId(id, async (challengeId) => {
    const result = await duplicateChallenge(challengeId);
    refresh();
    return result;
  });
}

/** The editor re-reads the challenge after each save, verify, or preview to refresh badges and the checklist. */
export async function getAdminChallengeAction(
  id: string,
): Promise<{ ok: true; challenge: AdminChallengeDetail } | { ok: false; error: "not_found" } | Forbidden | Bad> {
  const denied = await denyUnless(ADMIN_ONLY);
  if (denied) return denied;
  return withId(id, async (challengeId) => {
    const challenge = await getAdminChallenge(challengeId);
    return challenge ? { ok: true as const, challenge } : { ok: false as const, error: "not_found" as const };
  });
}
