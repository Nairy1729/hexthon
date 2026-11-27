/** A score ring, 64 or 96 px. `value` is the drawn share (0 to 100, may be fractional); `shown` is the number in the middle. */
export function ScoreRing({ value, shown, size = 64, toneTotal }: { value: number; shown: number; size?: 64 | 96; toneTotal: number }) {
  const stroke = size === 96 ? 8 : 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  const arc = toneTotal >= 75 ? "stroke-pass" : toneTotal >= 50 ? "stroke-warn" : "stroke-fail";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Total score ${toneTotal} out of 100`}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={arc}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-sm font-semibold">{shown}</span>
    </div>
  );
}
