import type { ComponentPropsWithoutRef, ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

// Headings use at most three sizes: h1 text-base, h2 text-sm, h3 and below text-xs.
const components: Components = {
  h1: ({ className, ...props }) => (
    <h1
      className={cn("mt-1 mb-2 text-base font-semibold tracking-tight", className)}
      {...props}
    />
  ),
  h2: ({ className, ...props }) => (
    <h2
      className={cn("mt-5 mb-2 border-b border-border pb-1 text-sm font-semibold", className)}
      {...props}
    />
  ),
  h3: ({ className, ...props }) => (
    <h3 className={cn("mt-4 mb-1 text-xs font-semibold uppercase", className)} {...props} />
  ),
  h4: ({ className, ...props }) => (
    <h4 className={cn("mt-4 mb-1 text-xs font-semibold uppercase", className)} {...props} />
  ),
  h5: ({ className, ...props }) => (
    <h5 className={cn("mt-4 mb-1 text-xs font-semibold uppercase", className)} {...props} />
  ),
  h6: ({ className, ...props }) => (
    <h6 className={cn("mt-4 mb-1 text-xs font-semibold uppercase", className)} {...props} />
  ),
  p: ({ className, ...props }) => (
    <p className={cn("my-2 text-sm leading-relaxed", className)} {...props} />
  ),
  ul: ({ className, ...props }) => (
    <ul className={cn("my-2 list-disc space-y-1 pl-5 text-sm", className)} {...props} />
  ),
  ol: ({ className, ...props }) => (
    <ol className={cn("my-2 list-decimal space-y-1 pl-5 text-sm", className)} {...props} />
  ),
  a: ({ className, ...props }) => (
    <a
      className={cn("text-indigo-600 underline underline-offset-2 dark:text-indigo-400", className)}
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  ),
  code: ({ className, ...props }) => (
    <code
      className={cn("rounded-sm bg-muted px-1 py-0.5 font-mono text-xs", className)}
      {...props}
    />
  ),
  pre: ({ className, ...props }) => (
    <pre
      className={cn(
        "my-2 overflow-x-auto rounded-md border border-border bg-muted p-2 font-mono text-xs leading-relaxed [&>code]:bg-transparent [&>code]:p-0",
        className,
      )}
      {...props}
    />
  ),
  table: ({ className, ...props }) => (
    <div className="my-2 overflow-x-auto">
      <table className={cn("w-full border-collapse text-xs", className)} {...props} />
    </div>
  ),
  th: ({ className, ...props }) => (
    <th
      className={cn("border border-border bg-muted px-2 py-1 text-left font-medium", className)}
      {...props}
    />
  ),
  td: ({ className, ...props }) => (
    <td className={cn("border border-border px-2 py-1", className)} {...props} />
  ),
  blockquote: ({ className, ...props }) => (
    <blockquote
      className={cn("my-2 border-l-2 border-border pl-3 text-muted-foreground", className)}
      {...props}
    />
  ),
};

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) {
    return textOf((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

/** GitHub-style heading id: "Prompt Quality (40)" becomes "prompt-quality-40". */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function withAnchors(base: Components): Components {
  const make = (tag: "h1" | "h2" | "h3") => {
    const Base = base[tag] as (props: ComponentPropsWithoutRef<typeof tag>) => ReactNode;
    const Anchored = (props: ComponentPropsWithoutRef<typeof tag>) =>
      Base({ ...props, id: headingId(textOf(props.children)) });
    return Anchored;
  };
  return { ...base, h1: make("h1"), h2: make("h2"), h3: make("h3") };
}

const anchored = withAnchors(components);

export function Markdown({ children, anchors = false }: { children: string; anchors?: boolean }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={anchors ? anchored : components}>
      {children}
    </ReactMarkdown>
  );
}

