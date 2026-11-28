"use client";

import { Loader2, RotateCcw, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { activeFilterCount, filtersToSearchParams, PHASE_VALUES, type EvaluatorFilters } from "@/lib/evaluator/filters";
import { phaseLabel } from "@/components/workspace/PhasePill";

const ALL = "all";

function FilterSelect({
  label,
  allLabel,
  value,
  onChange,
  options,
}: {
  label: string;
  allLabel: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
      <SelectTrigger size="sm" aria-label={label} className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The filters live in the URL: changing one replaces the query string and the server re-renders. */
export function FiltersBar({
  filters,
  challenges,
}: {
  filters: EvaluatorFilters;
  challenges: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(filters.q ?? "");
  const timer = useRef<number | null>(null);

  function apply(next: EvaluatorFilters) {
    const params = filtersToSearchParams(next).toString();
    startTransition(() => router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false }));
  }

  function update(patch: Partial<EvaluatorFilters>) {
    apply({ ...filters, ...patch });
  }

  useEffect(() => {
    setQuery(filters.q ?? "");
  }, [filters.q]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const active = activeFilterCount(filters);

  return (
    <section aria-label="Filters" className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border/80 bg-card/70 p-3 shadow-2xs backdrop-blur-xs">
      <FilterSelect
        label="Challenge"
        allLabel="All challenges"
        value={filters.challenge}
        onChange={(value) => update({ challenge: value })}
        options={challenges.map((challenge) => ({ value: challenge.id, label: challenge.title }))}
      />
      <FilterSelect
        label="Language"
        allLabel="All languages"
        value={filters.language}
        onChange={(value) => update({ language: value as EvaluatorFilters["language"] })}
        options={[
          { value: "python", label: "Python" },
          { value: "javascript", label: "JavaScript" },
        ]}
      />
      <FilterSelect
        label="Phase"
        allLabel="All phases"
        value={filters.phase}
        onChange={(value) => update({ phase: value as EvaluatorFilters["phase"] })}
        options={PHASE_VALUES.map((phase) => ({ value: phase, label: phaseLabel(phase) }))}
      />
      <FilterSelect
        label="Score status"
        allLabel="Any score status"
        value={filters.scored}
        onChange={(value) => update({ scored: value as EvaluatorFilters["scored"] })}
        options={[
          { value: "scored", label: "Scored" },
          { value: "unscored", label: "Not scored" },
        ]}
      />
      <div className="flex items-center gap-1">
        <Input
          type="date"
          aria-label="From date"
          value={filters.from ?? ""}
          max={filters.to}
          className="h-7 w-36 font-mono text-xs"
          onChange={(event) => update({ from: event.target.value || undefined })}
        />
        <span className="text-xs text-muted-foreground">to</span>
        <Input
          type="date"
          aria-label="To date"
          value={filters.to ?? ""}
          min={filters.from}
          className="h-7 w-36 font-mono text-xs"
          onChange={(event) => update({ to: event.target.value || undefined })}
        />
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Search name or email"
          placeholder="Search name or email"
          value={query}
          className="h-7 w-56 pl-7 text-xs"
          onChange={(event) => {
            const value = event.target.value;
            setQuery(value);
            if (timer.current) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => update({ q: value.trim() || undefined }), 300);
          }}
        />
      </div>
      <Button type="button" size="sm" variant="ghost" disabled={active === 0} onClick={() => apply({})}>
        <RotateCcw />
        Reset
      </Button>
      {pending ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading sessions" /> : null}
      {active > 0 ? (
        <span className="font-mono text-xs text-muted-foreground">
          {active} {active === 1 ? "filter" : "filters"} active
        </span>
      ) : null}
    </section>
  );
}
