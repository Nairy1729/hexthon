const ORB_BLUR = "blur(110px)";

/**
 * Modern ambient lighting layer with soft luminous spheres and subtle perspective grid
 */
export function Ambient() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <style>{`
        @keyframes landing-drift-a { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(6vw, 4vh, 0); } }
        @keyframes landing-drift-b { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-5vw, -6vh, 0); } }
        .landing-orb-a { animation: landing-drift-a 60s ease-in-out infinite alternate; }
        .landing-orb-b { animation: landing-drift-b 60s ease-in-out infinite alternate; }
        @media (prefers-reduced-motion: reduce) { .landing-orb-a, .landing-orb-b { animation: none; } }
      `}</style>
      <div
        className="landing-orb-a absolute -top-[10%] right-[5%] size-[700px] rounded-full"
        style={{
          background: "radial-gradient(closest-side, color-mix(in oklab, var(--primary) 15%, transparent), transparent)",
          filter: ORB_BLUR,
        }}
      />
      <div
        className="landing-orb-b absolute top-[40%] left-[-10%] size-[600px] rounded-full"
        style={{
          background: "radial-gradient(closest-side, color-mix(in oklab, var(--pass) 10%, transparent), transparent)",
          filter: ORB_BLUR,
        }}
      />
      {/* Top Center Radiant Spotlight */}
      <div
        className="pointer-events-none absolute top-0 left-1/2 h-[420px] w-[1000px] -translate-x-1/2 opacity-40 dark:opacity-65"
        style={{
          background:
            "radial-gradient(50% 100% at 50% 0%, color-mix(in srgb, var(--primary) 35%, transparent) 0%, color-mix(in srgb, var(--primary) 8%, transparent) 60%, transparent 100%)",
        }}
      />
      <svg className="absolute inset-0 size-full text-foreground opacity-[0.04]">
        <defs>
          <pattern id="landing-grid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#landing-grid)" />
      </svg>
    </div>
  );
}
