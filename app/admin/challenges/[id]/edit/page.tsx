import { notFound } from "next/navigation";
import { ChallengeEditor } from "@/components/admin/ChallengeEditor";
import { isEditorTab } from "@/components/admin/editor-types";
import { getAdminChallenge } from "@/lib/admin/queries";
import { idSchema } from "@/lib/admin/schemas";

export const dynamic = "force-dynamic";

export default async function EditChallengePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!idSchema.safeParse(id).success) notFound();
  const challenge = await getAdminChallenge(id);
  if (!challenge) notFound();
  return <ChallengeEditor initial={challenge} initialTab={isEditorTab(tab) ? tab : "details"} />;
}
