const ORB_BLUR = "blur(96px)";

/**
 * The hero's backdrop: two large soft orbs (accent and pass, from the theme
 * tokens) drifting over 120 s, and a 64 px hairline grid at 3% ink. Behind the
 * content, never interactive. The drift stops under reduced motion.
 */
export function Ambient() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <style>{`
        @keyframes landing-drift-a { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(8vw, 6vh, 0); } }
        @keyframes landing-drift-b { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-7vw, -8vh, 0); } }
        .landing-orb-a { animation: landing-drift-a 120s ease-in-out infinite alternate; }
        .landing-orb-b { animation: landing-drift-b 120s ease-in-out infinite alternate; }
        @media (prefers-reduced-motion: reduce) { .landing-orb-a, .landing-orb-b { animation: none; } }
      `}</style>
      <div
        className="landing-orb-a absolute -top-[20%] right-[-10%] size-[900px] rounded-full"
        style={{
          background: "radial-gradient(closest-side, color-mix(in oklab, var(--primary) 6%, transparent), transparent)",
          filter: ORB_BLUR,
        }}
      />
      <div
        className="landing-orb-b absolute bottom-[-25%] left-[-15%] size-[800px] rounded-full"
        style={{
          background: "radial-gradient(closest-side, color-mix(in oklab, var(--pass) 4%, transparent), transparent)",
          filter: ORB_BLUR,
        }}
      />
      <svg className="absolute inset-0 size-full text-foreground opacity-[0.03]">
        <defs>
          <pattern id="landing-grid" width="64" height="64" patternUnits="userSpaceOnUse">
            <path d="M 64 0 L 0 0 0 64" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#landing-grid)" />
      </svg>
    </div>
  );
}
