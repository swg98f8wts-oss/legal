import type { ReviewTablePayload, TimelinePayload, TipTapDocJson } from "@/types/legal";

function escapeCsvCell(val: string): string {
  const clean = val.replace(/\r?\n/g, " ");
  if (/[;"\n,]/.test(clean)) return `"${clean.replace(/"/g, '""')}"`;
  return clean;
}

/** Exports Review Table to UTF-8 BOM semicolon-delimited CSV (opens cleanly in Russian Excel). */
export function downloadReviewTableCsv(title: string, payload: ReviewTablePayload): void {
  const header = ["Документ", "На проверке", ...payload.columns.map((c) => c.name)];
  const lines = [header.map(escapeCsvCell).join(";")];
  for (const row of payload.rows) {
    const cols = payload.columns.map((col) => {
      const cell = row.cells[col.id];
      if (!cell) return "";
      const loc = cell.location_label ? ` (${cell.location_label})` : "";
      return `${cell.value}${loc}`;
    });
    lines.push([row.filename, row.needs_review ? "Да" : "Нет", ...cols].map(escapeCsvCell).join(";"));
  }
  const bom = "\uFEFF";
  const blob = new Blob([bom + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[^\p{L}\p{N}\s_-]+/gu, "").trim() || "review-table"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Converts a Review Table into TipTap ProseMirror JSON for saving & editing in Legal's Word-like DocumentEditor. */
export function buildReviewTableTipTapDoc(title: string, payload: ReviewTablePayload): { json: TipTapDocJson; plain: string } {
  const headerCells = ["Документ", ...payload.columns.map((c) => c.name)].map((label) => ({
    type: "tableHeader",
    content: [{ type: "paragraph", content: [{ type: "text", text: label }] }],
  }));

  const bodyRows = payload.rows.map((row) => ({
    type: "tableRow",
    content: [
      {
        type: "tableCell",
        content: [{ type: "paragraph", content: [{ type: "text", text: row.filename }] }],
      },
      ...payload.columns.map((col) => {
        const cell = row.cells[col.id];
        const txt = cell ? `${cell.value}${cell.location_label ? ` [${cell.location_label}]` : ""}` : "";
        return {
          type: "tableCell",
          content: [{ type: "paragraph", content: txt ? [{ type: "text", text: txt }] : [] }],
        };
      }),
    ],
  }));

  const json: TipTapDocJson = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: title }] },
      { type: "table", content: [{ type: "tableRow", content: headerCells }, ...bodyRows] },
    ],
  };

  const plain = [
    title,
    ...payload.rows.map((r) => `${r.filename}: ${payload.columns.map((c) => `${c.name} — ${r.cells[c.id]?.value ?? ""}`).join("; ")}`),
  ].join("\n");

  return { json, plain };
}

/** Converts a procedural Timeline into TipTap ProseMirror JSON for Legal's DocumentEditor. */
export function buildTimelineTipTapDoc(title: string, payload: TimelinePayload): { json: TipTapDocJson; plain: string } {
  const nodes: Record<string, unknown>[] = [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: title }] },
  ];
  const plainLines = [title];
  for (const ev of payload.events) {
    const line = `${ev.display_date || ev.date} — ${ev.event}. ${ev.summary}${ev.filename ? ` (${ev.filename}${ev.location_label ? `, ${ev.location_label}` : ""})` : ""}`;
    nodes.push({ type: "paragraph", content: [{ type: "text", text: line }] });
    plainLines.push(line);
  }
  return { json: { type: "doc", content: nodes }, plain: plainLines.join("\n") };
}
