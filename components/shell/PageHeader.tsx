import { StaggerItem } from "./StaggerItem";

/** The one page header: title, description, and actions on the right. 32px below the nav, 24px before the content. */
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
    <StaggerItem>
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 pt-8 pb-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-base font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </header>
    </StaggerItem>
  );
}