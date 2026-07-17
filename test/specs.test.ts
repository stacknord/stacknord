import { describe, it, expect } from "vitest";
import { coerceSpecTable, parseSpecsTsv, specsToTsv, renderSpecTable } from "../src/lib/specs";

describe("coerceSpecTable", () => {
  it("accepts a well-formed table", () => {
    expect(coerceSpecTable({ columns: ["A", "B"], rows: [["1", "2"]] }))
      .toEqual({ columns: ["A", "B"], rows: [["1", "2"]] });
  });
  it("rejects junk", () => {
    expect(coerceSpecTable(null)).toBeNull();
    expect(coerceSpecTable({})).toBeNull();
    expect(coerceSpecTable({ columns: "A", rows: [] })).toBeNull();
    expect(coerceSpecTable({ columns: ["A"], rows: "x" })).toBeNull();
  });
  it("stringifies non-string cells and pads short rows", () => {
    expect(coerceSpecTable({ columns: ["A", "B"], rows: [[1, null]] }))
      .toEqual({ columns: ["A", "B"], rows: [["1", ""]] });
  });
});

describe("TSV round-trip", () => {
  it("parses a header + rows", () => {
    expect(parseSpecsTsv("Parameter\tUnit\tSN-PT-2500\nCapacity\tkg\t2500"))
      .toEqual({ columns: ["Parameter", "Unit", "SN-PT-2500"], rows: [["Capacity", "kg", "2500"]] });
  });
  it("returns null for empty input", () => {
    expect(parseSpecsTsv("   ")).toBeNull();
  });
  it("round-trips losslessly", () => {
    const t = { columns: ["A", "B"], rows: [["1", "2"], ["3", "4"]] };
    expect(parseSpecsTsv(specsToTsv(t))).toEqual(t);
  });
});

describe("renderSpecTable", () => {
  it("renders a scrollable table with headers and cells", () => {
    const html = renderSpecTable({ columns: ["Parameter", "Unit"], rows: [["Capacity", "kg"]] });
    expect(html).toContain("spec-table-wrap");
    expect(html).toContain("<th>Parameter</th>");
    expect(html).toContain("<td>Capacity</td>");
  });
  it("escapes hostile cells", () => {
    const html = renderSpecTable({ columns: ["<script>alert(1)</script>"], rows: [["<img onerror=x>"]] });
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img onerror");
  });
  it("returns empty string for a table with no rows", () => {
    expect(renderSpecTable({ columns: ["A"], rows: [] })).toBe("");
  });
});
