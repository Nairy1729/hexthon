import { traceSchema, type Trace } from "./traceSchema";
import raw from "./trace.json";

export type { Trace, TraceComponent } from "./traceSchema";
export { excerpt } from "./excerpt";

/** The committed trace, validated. Throws on a malformed file so the build fails loudly. */
export function loadTrace(): Trace {
  return traceSchema.parse(raw);
}
