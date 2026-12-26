/**
 * Safe RFC 4180 CSV exporter with spreadsheet formula-injection neutralization.
 * Prefixes values starting with =, +, -, @, tab, or carriage return with a single quote.
 */

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const needsFormulaPrefix = /^[=+\-@\t\r]/.test(raw);
  const safe = needsFormulaPrefix ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildCsvContent(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export function downloadCsv(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[]
): void {
  const csv = buildCsvContent(headers, rows);
  // UTF-8 BOM helps Excel open INR / Unicode strings cleanly
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
