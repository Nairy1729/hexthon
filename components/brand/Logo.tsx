import { cn } from "@/lib/utils";

export type LogoSize = "sm" | "md" | "lg";

export function LogoMark({ className, size = "md" }: { className?: string; size?: LogoSize }) {
  const containerSize =
    size === "sm" ? "size-7 rounded-lg" : size === "lg" ? "size-11 rounded-2xl" : "size-8 rounded-xl";
  const iconSize = size === "sm" ? "size-4" : size === "lg" ? "size-7" : "size-5";

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden border border-primary/30 bg-gradient-to-br from-primary/25 via-primary/10 to-transparent shadow-md shadow-primary/20 backdrop-blur-md transition-all duration-300 hover:scale-105 hover:border-primary/60 hover:shadow-lg hover:shadow-primary/35 active:scale-95",
        containerSize,
        className,
      )}
      aria-hidden="true"
    >
      {/* Specular highlight beam across the top edge */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent" />

      <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className={iconSize}>
        <defs>
          <linearGradient id="v-blade-left" x1="4" y1="5" x2="16" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#3b82f6" />
            <stop offset="1" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="v-blade-right" x1="16" y1="5" x2="28" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#93c5fd" />
            <stop offset="0.5" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#2563eb" />
          </linearGradient>
          <linearGradient id="v-facet" x1="16" y1="8" x2="16" y2="21" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#60a5fa" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {/* Faceted Left Blade */}
        <path
          d="M4 6.5C4 5.67157 4.67157 5 5.5 5H11.2C11.7583 5 12.2758 5.31108 12.5358 5.80517L16 12.4L9.5 25.5C9.25 26.0 8.7 26.3 8.1 26.1L4.8 24.8C4.3 24.6 4 24.1 4 23.5V6.5Z"
          fill="url(#v-blade-left)"
        />

        {/* Faceted Right Blade */}
        <path
          d="M28 6.5C28 5.67157 27.3284 5 26.5 5H20.8C20.2417 5 19.7242 5.31108 19.4642 5.80517L16 12.4L16.2 24.8C16.2 25.4 16.7 25.9 17.3 26L23.8 26.8C24.4 26.9 25 26.5 25.3 26L28 20.8V6.5Z"
          fill="url(#v-blade-right)"
        />

        {/* Center Dynamic Diamond / Core Aperture */}
        <path d="M16 11L18.8 17.5L16 23.5L13.2 17.5L16 11Z" fill="url(#v-facet)" />

        {/* Ambient Core Light Pip */}
        <circle cx="16" cy="17.5" r="1.5" fill="#ffffff" />
      </svg>
    </div>
  );
}

export function Logo({
  className,
  size = "md",
  showBadge = true,
}: {
  className?: string;
  size?: LogoSize;
  showBadge?: boolean;
}) {
  const textSize = size === "sm" ? "text-sm" : size === "lg" ? "text-2xl" : "text-base";

  return (
    <span
      className={cn(
        "group inline-flex items-center gap-2.5 text-foreground transition-opacity hover:opacity-95 select-none",
        className,
      )}
    >
      <LogoMark size={size} />
      <span className="flex items-baseline gap-1">
        <span
          className={cn(
            "font-sans font-extrabold tracking-tight text-foreground transition-colors group-hover:text-primary",
            textSize,
          )}
        >
          Verdict
        </span>
        <span className="font-mono text-[10px] font-bold text-primary tracking-wider">.AI</span>
      </span>
      {showBadge ? (
        <span className="rounded-full border border-primary/25 bg-gradient-to-r from-primary/15 to-primary/5 px-2 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-primary uppercase shadow-2xs">
          Evaluation
        </span>
      ) : null}
    </span>
  );
}
