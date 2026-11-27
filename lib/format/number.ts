/**
 * Number formatting for charts, tables and tiles. Pure, always en-US, so the
 * server and the client render the same string. Non-finite input renders "—".
 */
const LOCALE = "en-US";
const DASH = "—";

const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });

/** `1,234`. Rounds to the nearest integer and never prints `-0`. */
export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return DASH;
  return (Math.round(value) || 0).toLocaleString(LOCALE);
}

/** `12.5`, at most `digits` decimals and no trailing zeros. */
export function formatNumber(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor || 0;
  return rounded.toLocaleString(LOCALE, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** `1.2K`, `3.4M`. For axis ticks only; tables and tooltips use the exact helpers. */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return DASH;
  return compact.format(value || 0);
}

/** `12.5%` from a value already in percent (0 to 100). */
export function formatPct(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return DASH;
  return `${formatNumber(value, digits)}%`;
}

/** `$0.0021` below one cent so a small cost does not read as zero, `$1,234.50` otherwise. */
export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return DASH;
  if (value === 0) return "$0.00";
  const digits = Math.abs(value) < 0.01 ? 4 : 2;
  const text = Math.abs(value).toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${value < 0 ? "-" : ""}$${text}`;
}

/** `1,234 tok`. */
export function formatTokens(value: number): string {
  if (!Number.isFinite(value)) return DASH;
  return `${formatInt(value)} tok`;
}

/** `45s`, `2m 05s`, `1h 02m` from milliseconds. Negative input clamps to `0s`. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return DASH;
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) return `${hours}h ${pad(minutes)}m`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}
