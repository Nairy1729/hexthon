export type DownloadResult = { ok: true; filename: string } | { ok: false; message: string };

/** Fetches an export and hands the file to the browser. Reports failures instead of navigating to an error page. */
export async function downloadFile(url: string): Promise<DownloadResult> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    return { ok: false, message: "The export did not reach the server. Check the connection and try again." };
  }
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) detail = `${detail}, ${body.error}`;
    } catch {
      // The body was not JSON; the status is enough.
    }
    return { ok: false, message: `The export failed (${detail}).` };
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const filename = match?.[1] ?? "verdict-export.xlsx";
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
  return { ok: true, filename };
}
