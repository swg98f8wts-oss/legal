import { ipc } from "@/lib/ipc";
import type { OcrPageInput, VaultFileRecord } from "@/types/legal";

const MAX_OCR_PAGES_PER_RUN = 30;

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = window.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders scanned PDF pages locally in WebView2 using Vite-bundled `pdfjs-dist` (zero CDN),
 * encodes each page as a compact JPEG base64 payload, and runs Vision OCR via Rust IPC.
 * For image files (`.png`/`.jpg`/`.webp`), delegates directly to Rust.
 */
export async function runVaultFileOcr(
  file: VaultFileRecord,
  onStatus?: (label: string) => void,
): Promise<VaultFileRecord> {
  const ext = file.ext.toLowerCase();
  if (ext !== "pdf") {
    onStatus?.("Распознавание изображения...");
    return ipc.ocrVaultFilePages(file.id, []);
  }

  onStatus?.("Подготовка страниц PDF...");
  const b64 = await ipc.readVaultFileBytes(file.id);
  const rawBytes = base64ToUint8Array(b64);

  const pdfjs = await import("pdfjs-dist");
  const workerUrl = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const loadingTask = pdfjs.getDocument({ data: rawBytes });
  const pdf = await loadingTask.promise;
  const pageLimit = Math.min(pdf.numPages, MAX_OCR_PAGES_PER_RUN);
  const pages: OcrPageInput[] = [];

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Не удалось инициализировать холст для рендера PDF");

  for (let p = 1; p <= pageLimit; p += 1) {
    onStatus?.(`Рендер стр. ${p} из ${pageLimit}...`);
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.6 });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const commaIdx = dataUrl.indexOf(",");
    pages.push({
      page_number: p,
      image_base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
      mime: "image/jpeg",
    });
  }

  canvas.width = 0;
  canvas.height = 0;
  onStatus?.(`Vision OCR: отправка ${pages.length} стр....`);
  return ipc.ocrVaultFilePages(file.id, pages);
}
