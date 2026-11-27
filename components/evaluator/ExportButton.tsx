"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadFile } from "./download";

export function ExportButton({
  url,
  label,
  disabled,
  size = "sm",
}: {
  url: string;
  label: string;
  disabled?: boolean;
  size?: "sm" | "default";
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size={size}
      variant="outline"
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        const result = await downloadFile(url);
        setBusy(false);
        if (result.ok) toast.success(`Saved ${result.filename}`);
        else toast.error(result.message);
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Download />}
      {busy ? "Exporting" : label}
    </Button>
  );
}
