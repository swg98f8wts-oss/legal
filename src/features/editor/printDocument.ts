import type { HeaderFooterConfig } from "@/features/editor/HeaderFooterBar";
import type { PageMargins } from "@/features/editor/MarginsModal";

export interface PrintDocumentOptions {
  html: string;
  title: string;
  sheetFont: string;
  margins: PageMargins;
  headerFooter: HeaderFooterConfig;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripScreenPagePush(html: string): string {
  return html
    .replace(/--(?:page|row)-push\s*:\s*[^;"']+;?/gi, "")
    .replace(/\sdata-page-pushed="[^"]*"/gi, "");
}

function buildPrintCss(sheetFont: string, margins: PageMargins, align: HeaderFooterConfig["align"]): string {
  const safeFont = sheetFont.replace(/["'\\;]/g, "");
  return `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body {
  margin: 0; padding: 0; width: 210mm; background: #FFFFFF; color: #0F0E0D;
  font-family: "${safeFont}", "Times New Roman", "PT Serif", Georgia, serif;
  font-size: 12pt; line-height: 1.5; zoom: 1;
}
table.print-shell { width: 210mm; border-collapse: collapse; border-spacing: 0; table-layout: fixed; }
table.print-shell > thead { display: table-header-group; }
table.print-shell > tfoot { display: table-footer-group; }
table.print-shell > thead > tr > td,
table.print-shell > tfoot > tr > td,
table.print-shell > tbody > tr > td { border: none; }
.print-header-band {
  height: ${margins.topMm}mm; padding: 4mm ${margins.rightMm}mm 2mm ${margins.leftMm}mm;
  text-align: ${align}; font-size: 10pt; color: #6B6760; vertical-align: middle;
}
.print-footer-band {
  height: ${margins.bottomMm}mm; padding: 2mm ${margins.rightMm}mm 4mm ${margins.leftMm}mm;
  text-align: ${align}; font-size: 10pt; color: #6B6760; vertical-align: middle;
}
.print-body-cell { padding: 0 ${margins.rightMm}mm 0 ${margins.leftMm}mm; vertical-align: top; }
.print-prose { width: 100%; overflow-wrap: break-word; color: #0F0E0D; white-space: break-spaces; tab-size: 48px; }
.print-prose > * { margin-top: var(--space-before, 0pt); }
.print-prose p { margin-bottom: var(--space-after, 8pt); }
.print-prose h1 { font-size: 15pt; font-weight: 700; margin-top: var(--space-before, 14pt); margin-bottom: var(--space-after, 8pt); break-after: avoid; page-break-after: avoid; }
.print-prose h2 { font-size: 13pt; font-weight: 700; margin-top: var(--space-before, 12pt); margin-bottom: var(--space-after, 6pt); break-after: avoid; page-break-after: avoid; }
.print-prose h3 { font-size: 12pt; font-weight: 700; margin-top: var(--space-before, 10pt); margin-bottom: var(--space-after, 4pt); break-after: avoid; page-break-after: avoid; }
.print-prose blockquote { border-left: 2px solid #D5D3CE; padding-left: 12pt; margin: 0 0 8pt; color: #33312C; }
.print-prose strong, .print-prose b { font-weight: 700; }
.print-prose ul { list-style: disc; padding-left: 20pt; margin: 0 0 8pt; }
.print-prose ol { list-style: decimal; padding-left: 20pt; margin: 0 0 8pt; }
.print-prose ol[data-list-style="legal"], .print-prose ol[data-list-style="legal"] ol { counter-reset: legal-item; list-style: none; padding-left: 18pt; }
.print-prose ol[data-list-style="legal"] li { counter-increment: legal-item; }
.print-prose ol[data-list-style="legal"] li > p:first-child::before { content: counters(legal-item, ".") ". "; font-weight: 500; }
.print-prose ol[data-list-style="word-alpha"] { list-style-type: decimal; }
.print-prose ol[data-list-style="word-alpha"] ol { list-style-type: lower-alpha; }
.print-prose ol[data-list-style="word-alpha"] ol ol { list-style-type: lower-roman; }
.print-prose ol[data-list-style="roman"] { list-style-type: upper-roman; }
.print-prose ol[data-list-style="roman"] ol { list-style-type: upper-alpha; }
.print-prose ol[data-list-style="roman"] ol ol { list-style-type: decimal; }
.print-prose table { border-collapse: collapse; width: 100%; margin-bottom: 10pt; font-size: 10.5pt; table-layout: auto; }
.print-prose tr { break-inside: avoid; page-break-inside: avoid; }
.print-prose th, .print-prose td { border: 1px solid #C5C2BC; padding: 5pt 7pt; vertical-align: top; }
.print-prose th { background-color: #F4F3F1; font-weight: 700; }
.print-prose hr[data-page-break="true"] { display: block; height: 0; border: 0; margin: 0; padding: 0; break-after: page; page-break-after: always; visibility: hidden; }
.print-prose .spell-typo, .print-prose .legal-citation { text-decoration: none !important; background: transparent !important; }
.print-prose .template-var-chip { background: transparent !important; border: none !important; padding: 0 !important; }
.print-prose [style*="color: rgb(250, 250, 249)"], .print-prose [style*="color: #fafaf9" i],
.print-prose [style*="color: #ffffff" i], .print-prose [style*="color: rgb(255, 255, 255)"] { color: #0F0E0D !important; }
`;
}

export function buildPrintHtml(opts: PrintDocumentOptions): string {
  const cleanBody = stripScreenPagePush(opts.html);
  const headerText = escapeHtml(opts.headerFooter.headerText.trim());
  const footerText = escapeHtml(opts.headerFooter.footerText.trim());
  const css = buildPrintCss(opts.sheetFont, opts.margins, opts.headerFooter.align);

  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(opts.title || "Документ")}</title>
<style>${css}</style>
</head>
<body>
<table class="print-shell">
  <thead><tr><td class="print-header-band">${headerText}</td></tr></thead>
  <tfoot><tr><td class="print-footer-band">${footerText}</td></tr></tfoot>
  <tbody><tr><td class="print-body-cell"><div class="print-prose">${cleanBody}</div></td></tr></tbody>
</table>
</body>
</html>`;
}

/** Prints the A4 document cleanly from an isolated hidden iframe (zero UI scaling, zero double margins, zero browser header/footer). */
export function printEditorDocument(opts: PrintDocumentOptions): void {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument ?? win?.document;
  if (!win || !doc) {
    iframe.remove();
    window.print();
    return;
  }

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    iframe.remove();
  };

  doc.open();
  doc.write(buildPrintHtml(opts));
  doc.close();

  win.onafterprint = cleanup;
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(cleanup, 60_000);
    }
  }, 60);
}
