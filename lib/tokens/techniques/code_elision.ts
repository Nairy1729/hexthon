import { CODE_ELISION_NOTE, elideAssistantReply } from "../context/format";
import type { ContextDraft, Technique } from "../types";

/**
 * Replaces fenced code in earlier assistant replies with a short note and
 * trims their explanations to 240 characters. The candidate's own prompts stay
 * verbatim. The current code is always sent with the request, so nothing the
 * model needs is lost.
 */
export function apply(draft: ContextDraft): ContextDraft {
  let changed = 0;
  const history = draft.history.map((message) => {
    if (message.role !== "assistant") return message;
    const content = elideAssistantReply(message.content);
    if (content === message.content) return message;
    changed += 1;
    return { ...message, content };
  });
  if (changed === 0) return draft;
  return {
    ...draft,
    history,
    techniques: [...draft.techniques, "code_elision"],
    notes: [...draft.notes, `code_elision: trimmed ${changed} earlier ${changed === 1 ? "reply" : "replies"} (${CODE_ELISION_NOTE})`],
  };
}

export const codeElision: Technique = { key: "code_elision", apply };
