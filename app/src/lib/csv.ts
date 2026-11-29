// Builds a CSV file in the browser and downloads it.
export function downloadCsv(
  filename: string,
  header: string[],
  rows: (string | number | null)[][]
): void {
  const esc = (v: string | number | null): string => {
    let s = v === null ? "" : String(v);
    // Stop spreadsheet programs from treating text as a formula
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [header, ...rows].map((r) => r.map(esc).join(","));
  // The leading mark helps Excel read the file as UTF-8
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}