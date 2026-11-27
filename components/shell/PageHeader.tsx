export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  /** Right-aligned controls, such as a back link. */
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-4">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="truncate text-base font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}
