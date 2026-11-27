"use client";

import { useEffect, useMemo, useRef } from "react";
import type { FieldValues, UseFormReturn, Path } from "react-hook-form";
import { toast } from "sonner";
import type { Forbidden } from "@/lib/auth/guard";
import type { SaveResult } from "@/lib/admin/mutations";
import type { SaveSuccess } from "@/lib/admin/mutations";
import type { SaveHandler, TabProps } from "./editor-types";

type ActionResult = SaveResult | Forbidden | { ok: false; error: "invalid"; fields: Record<string, string> } | { ok: false; error: "bad_request" };

/**
 * Wires one tab's react-hook-form to the editor shell: reports dirtiness,
 * registers the save handler for the header button and Ctrl/Cmd+S, and maps
 * server field errors back onto the form.
 */
export function useTabForm<T extends FieldValues>(
  form: UseFormReturn<T>,
  props: Pick<TabProps, "onDirtyChange" | "registerSave" | "onSaved">,
  save: (values: T) => Promise<ActionResult>,
  afterSave?: (result: SaveSuccess, values: T) => void,
): SaveHandler {
  const { isDirty } = form.formState;
  const { onDirtyChange, registerSave, onSaved } = props;

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const latest = useRef({ save, afterSave, onSaved });
  latest.current = { save, afterSave, onSaved };

  const handler = useMemo<SaveHandler>(
    () => () =>
      new Promise<boolean>((resolve) => {
        void form.handleSubmit(
          async (values) => {
            try {
              const result = await latest.current.save(values);
              if (result.ok) {
                form.reset(values);
                latest.current.onSaved(result);
                latest.current.afterSave?.(result, values);
                resolve(true);
                return;
              }
              if (result.error === "invalid") {
                for (const [path, message] of Object.entries(result.fields)) {
                  form.setError(path as Path<T>, { type: "server", message });
                }
                toast.error(`Fix ${Object.keys(result.fields).length} ${Object.keys(result.fields).length === 1 ? "field" : "fields"} before saving.`);
              } else if (result.error === "forbidden") {
                toast.error("Only the admin persona can save challenges.");
              } else if (result.error === "not_found") {
                toast.error("This challenge no longer exists. Return to the list.");
              } else {
                toast.error("The request was malformed. Reload the page.");
              }
              resolve(false);
            } catch {
              toast.error("The save did not reach the server. Check the connection and press Save again.");
              resolve(false);
            }
          },
          (errors) => {
            const count = Object.keys(errors).length;
            toast.error(`Fix ${count} ${count === 1 ? "section" : "sections"} with errors before saving.`);
            resolve(false);
          },
        )();
      }),
    [form],
  );

  useEffect(() => {
    registerSave(handler);
    return () => registerSave(null);
  }, [handler, registerSave]);

  return handler;
}
