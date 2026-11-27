import { useId } from "react";
import { markerPath, type MarkerShape } from "./scale";

/** A 10px colour chip for legends and tooltips: a square, a marker shape, a dashed outline or a hatch. */
export function Swatch({
  color,
  shape = "square",
  variant = "solid",
}: {
  color: string;
  shape?: MarkerShape;
  variant?: "solid" | "hatched" | "outline";
}) {
  const patternId = `swatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  if (variant === "outline") {
    return (
      <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden className="shrink-0">
        <rect x={0.5} y={0.5} width={9} height={9} fill="none" stroke={color} strokeDasharray="2 2" />
      </svg>
    );
  }
  if (variant === "hatched") {
    return (
      <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden className="shrink-0">
        <defs>
          <pattern id={patternId} width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={3} stroke={color} strokeWidth={1.5} />
          </pattern>
        </defs>
        <rect x={0.5} y={0.5} width={9} height={9} fill={`url(#${patternId})`} stroke={color} />
      </svg>
    );
  }
  return (
    <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden className="shrink-0">
      <path d={markerPath(shape, 5, 5, shape === "square" ? 5.6 : 4.2)} fill={color} />
    </svg>
  );
}
