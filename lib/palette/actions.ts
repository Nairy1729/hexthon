"use client";

import { useEffect, useRef } from "react";

/**
 * The command palette asks the page in front of it to do something (run the
 * tests, open the history drawer) with a window event, so the palette needs no
 * handle on the workspace's state.
 */
export const PALETTE_ACTION_EVENT = "verdict:palette-action";

export type PaletteAction = "run" | "submit" | "history" | "print";

export function dispatchPaletteAction(action: PaletteAction): void {
  window.dispatchEvent(new CustomEvent<PaletteAction>(PALETTE_ACTION_EVENT, { detail: action }));
}

/** Runs `handler` whenever the palette fires `action` while this component is mounted. */
export function usePaletteAction(action: PaletteAction, handler: () => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = (event: Event) => {
      if ((event as CustomEvent<PaletteAction>).detail === action) ref.current();
    };
    window.addEventListener(PALETTE_ACTION_EVENT, listener);
    return () => window.removeEventListener(PALETTE_ACTION_EVENT, listener);
  }, [action]);
}
