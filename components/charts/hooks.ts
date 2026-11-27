"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { MOUNT_ANIMATION_MS } from "./theme";

const COLOR_VARS = {
  chart1: "--chart-1",
  chart2: "--chart-2",
  chart3: "--chart-3",
  chart4: "--chart-4",
  chart5: "--chart-5",
  border: "--border",
  muted: "--muted",
  mutedForeground: "--muted-foreground",
  card: "--card",
} as const;

export type ChartColors = Record<keyof typeof COLOR_VARS, string>;
const COLOR_KEYS = Object.keys(COLOR_VARS) as Array<keyof typeof COLOR_VARS>;

const FALLBACK_COLORS = Object.fromEntries(COLOR_KEYS.map((key) => [key, `var(${COLOR_VARS[key]})`])) as ChartColors;

let cachedColors: ChartColors = FALLBACK_COLORS;

function readColors(): ChartColors {
  const style = getComputedStyle(document.documentElement);
  const next = Object.fromEntries(
    COLOR_KEYS.map((key) => [key, style.getPropertyValue(COLOR_VARS[key]).trim() || FALLBACK_COLORS[key]]),
  ) as ChartColors;
  if (COLOR_KEYS.some((key) => next[key] !== cachedColors[key])) cachedColors = next;
  return cachedColors;
}

function subscribeTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/**
 * The chart-1..5 and surface tokens as computed colours. Re-read synchronously when the theme
 * class on <html> changes, so the next paint already uses the new theme.
 */
export function useChartColors(): ChartColors {
  return useSyncExternalStore(subscribeTheme, readColors, () => FALLBACK_COLORS);
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

/** True only during the first mount animation window; data refreshes after it never animate. */
export function useAnimateOnce(duration = MOUNT_ANIMATION_MS): boolean {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setActive(false), duration + 100);
    return () => window.clearTimeout(timer);
  }, [duration]);
  return active && !reduced;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The content-box size of the element, or null until it has been measured. */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = (width: number, height: number) => {
      const next = { width: Math.floor(width), height: Math.floor(height) };
      setSize((previous) => (previous && previous.width === next.width && previous.height === next.height ? previous : next));
    };
    const rect = element.getBoundingClientRect();
    if (rect.width > 0) update(element.clientWidth, element.clientHeight);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0) update(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, size };
}
