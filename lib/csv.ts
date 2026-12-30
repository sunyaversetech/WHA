// Build and download CSV files in the browser, for exports made from data the
// page has already loaded.

export type CsvCell = string | number | null | undefined;

function cell(v: CsvCell): string {
  if (v == null) return "";
  let s = String(v);
  // A text cell starting with = + - or @ is run as a formula by spreadsheet
  // apps; names and notes come from other people, so neutralise those.
  // A plain number such as "-4.50" is left alone.
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: CsvCell[][]): string {
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

/** Save rows as a .csv file (UTF-8 with a BOM, so Excel reads accents and A$ correctly). */
export function downloadCsv(filename: string, rows: CsvCell[][]): void {
  const blob = new Blob(["\uFEFF", toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** A safe file-name part from free text: "Trendy Salon!" → "trendy-salon". */
export function fileSlug(text: string | null | undefined): string {
  return (text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "export";
}
