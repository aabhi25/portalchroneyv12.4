import path from "path";
import { pathToFileURL } from "url";
import { Worker } from "worker_threads";

/**
 * Reads the text layer of a PDF on a worker thread.
 *
 * pdf.js does its parsing on whatever thread calls it. On the main thread a
 * 200-page PDF froze every other request (chat, portal, live calls) for the whole
 * read, so the work runs on its own thread instead. At most MAX_RUNNING reads run
 * at once (the box has 2 CPUs); the rest wait their turn.
 */

export interface PdfTextItem { str: string; hasEOL: boolean; y: number | null }
export interface PdfTextPages { numPages: number; pages: PdfTextItem[][] }

const MAX_RUNNING = 2;
const TIMEOUT_MS = 60_000;

const pdfjsUrl = () =>
  pathToFileURL(path.join(process.cwd(), "node_modules/pdfjs-dist/legacy/build/pdf.mjs")).href;
const standardFontDataUrl = () => path.join(process.cwd(), "node_modules/pdfjs-dist/standard_fonts/");

// Runs inside the worker (plain JS: eval'd, so no extra file is needed in dist/).
const WORKER_SOURCE = `
const { parentPort, workerData } = require("worker_threads");
(async () => {
  let pdfjsLib;
  try {
    pdfjsLib = await import(workerData.pdfjsUrl);
  } catch (e) {
    parentPort.postMessage({ ok: false, loadFailed: true, error: (e && e.message) || String(e) });
    return;
  }
  try {
    const doc = await pdfjsLib.getDocument({
      data: workerData.data,
      standardFontDataUrl: workerData.standardFontDataUrl,
      verbosity: 0,
    }).promise;
    const last = Math.min(doc.numPages, workerData.maxPages);
    const pages = [];
    for (let n = 1; n <= last; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      pages.push(content.items.map((i) => ({
        str: typeof i.str === "string" ? i.str : "",
        hasEOL: !!i.hasEOL,
        y: Array.isArray(i.transform) && typeof i.transform[5] === "number" ? i.transform[5] : null,
      })));
    }
    await doc.destroy().catch(() => {});
    parentPort.postMessage({ ok: true, numPages: doc.numPages, pages });
  } catch (e) {
    parentPort.postMessage({ ok: false, error: (e && e.message) || String(e) });
  }
})();
`;

let running = 0;
const waiting: Array<() => void> = [];

async function takeTurn(): Promise<() => void> {
  if (running >= MAX_RUNNING) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    running--;
    waiting.shift()?.();
  };
}

/** The worker itself could not run (as opposed to a PDF that could not be read). */
class WorkerUnavailableError extends Error {}

function readOnWorker(data: Uint8Array, maxPages: number): Promise<PdfTextPages> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let worker: Worker;
    try {
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: { data, maxPages, pdfjsUrl: pdfjsUrl(), standardFontDataUrl: standardFontDataUrl() },
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      });
    } catch (e) {
      reject(new WorkerUnavailableError((e as Error).message));
      return;
    }
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      worker.terminate().catch(() => {});
      fn();
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error(`PDF reading took longer than ${TIMEOUT_MS / 1000}s`))),
      TIMEOUT_MS,
    );
    worker.once("message", (msg: any) =>
      finish(() => {
        if (msg?.ok) resolve({ numPages: msg.numPages, pages: msg.pages });
        else if (msg?.loadFailed) reject(new WorkerUnavailableError(msg.error));
        else reject(new Error(msg?.error || "PDF could not be read"));
      }),
    );
    // Out of memory means this PDF is too big to read: never retry it on the main thread.
    worker.once("error", (e: any) =>
      finish(() => reject(e?.code === "ERR_WORKER_OUT_OF_MEMORY" ? new Error("PDF is too large to read") : new WorkerUnavailableError(e.message))),
    );
    worker.once("exit", (code) =>
      finish(() => reject(new WorkerUnavailableError(`PDF worker stopped (exit ${code})`))),
    );
  });
}

/** Same read on the calling thread: only used when a worker cannot be started at all. */
async function readOnThisThread(data: Uint8Array, maxPages: number): Promise<PdfTextPages> {
  const pdfjsLib: any = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjsLib.getDocument({ data, standardFontDataUrl: standardFontDataUrl(), verbosity: 0 }).promise;
  const pages: PdfTextItem[][] = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((i: any) => ({
      str: typeof i.str === "string" ? i.str : "",
      hasEOL: !!i.hasEOL,
      y: typeof i.transform?.[5] === "number" ? i.transform[5] : null,
    })));
  }
  return { numPages: doc.numPages, pages };
}

/** Text items of each page (up to maxPages), read off the main thread. Throws if the PDF can't be read. */
export async function readPdfTextPages(input: Buffer | Uint8Array, opts: { maxPages?: number } = {}): Promise<PdfTextPages> {
  const maxPages = opts.maxPages ?? Number.MAX_SAFE_INTEGER;
  // Own copy: pdf.js may detach the buffer it is given.
  const data = new Uint8Array(input);
  const release = await takeTurn();
  try {
    return await readOnWorker(data, maxPages);
  } catch (e) {
    if (!(e instanceof WorkerUnavailableError)) throw e;
    console.warn(`[PDF] Worker unavailable (${e.message}); reading on the main thread`);
    return await readOnThisThread(new Uint8Array(input), maxPages);
  } finally {
    release();
  }
}
