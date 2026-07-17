import { esc } from "./collections";

/** A product's TECHNICAL SPECIFICATION: one header row + N body rows. */
export type SpecTable = { columns: string[]; rows: string[][] };

/**
 * Coerce a value to a string and normalize TSV delimiters.
 * Tab and newline are TSV delimiters, so if a cell contains them, they corrupt
 * the round-trip (tabs create extra columns, newlines create extra rows).
 * Normalize by collapsing any run of tab/CR/LF to a single space, then trim.
 * This ensures every value survives parseSpecsTsv → specsToTsv → parseSpecsTsv.
 */
const str = (v: unknown): string => {
  if (v == null) return "";
  return String(v)
    .replace(/[\t\r\n]+/g, " ")
    .trim();
};

/** Validate/normalise `data.specs` read from D1 (untrusted JSON blob). */
export function coerceSpecTable(v: unknown): SpecTable | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.columns) || !Array.isArray(o.rows)) return null;
  const columns = o.columns.map(str);
  if (!columns.length) return null;
  const rows = o.rows
    .filter(Array.isArray)
    .map((r) => {
      const cells = (r as unknown[]).map(str);
      // Pad/trim so every row matches the header width - a ragged row would
      // otherwise render a broken table.
      while (cells.length < columns.length) cells.push("");
      return cells.slice(0, columns.length);
    });
  return { columns, rows };
}

/** Admin edits specs as TSV (paste from a spec sheet / Excel). Line 1 = header. */
export function parseSpecsTsv(tsv: string): SpecTable | null {
  const lines = String(tsv ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const columns = lines[0].split("\t").map((c) => c.trim());
  if (!columns.length) return null;
  const rows = lines.slice(1).map((l) => l.split("\t").map((c) => c.trim()));
  return coerceSpecTable({ columns, rows });
}

/** Render a SpecTable back to TSV for the admin textarea. */
export function specsToTsv(s: SpecTable): string {
  return [
    s.columns.map(str).join("\t"),
    ...s.rows.map((r) => r.map(str).join("\t")),
  ].join("\n");
}

/**
 * Spec table HTML. Every cell is esc()'d - spec text is plain text and must
 * never be parsed as markup. Wrapped in an overflow-x:auto div because spec
 * tables are wide and the page body must never scroll sideways on mobile.
 */
export function renderSpecTable(s: SpecTable): string {
  if (!s.rows.length) return "";
  const head = s.columns.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = s.rows
    .map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<div class="spec-table-wrap"><table class="spec-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
