"use client";
import SkeletonScreen from "./SkeletonScreen";
import {useEffect, useRef, useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {PDFDocumentProxy, RenderTask} from "pdfjs-dist";
import {ChevronLeft, ChevronRight, Download, Printer, X, ZoomIn, ZoomOut} from "lucide-react";
import {Button} from "@/components/ui/button";
// Let Vite emit the matching worker; Vinext rewrites import.meta.url to a server file URL.
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

type Props = {client: SupabaseClient; path: string; title: string} & (
  {paper: true; onClose?: never} | {paper?: false; onClose: () => void}
);

async function downloadPdf(client: SupabaseClient, path: string, paper: boolean, signal: AbortSignal) {
  if (paper && path === "demo/number-algebra.pdf" && process.env.NEXT_PUBLIC_LMS_TARGET === "preview") {
    const response = await fetch("/number-algebra.pdf", {signal});
    if (!response.ok) throw new Error("Sample paper unavailable");
    return response.blob();
  }
  const {data, error} = await client.storage.from(paper ? "practice-tests" : "lesson-resources").download(path, {}, {signal});
  if (error || !data) throw new Error("Unable to open this document");
  return data;
}

export default function PdfViewer({client, path, title, paper = false, onClose}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const download = new AbortController();
    let task: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    let fileUrl = "";
    async function open() {
      try {
        const data = await downloadPdf(client, path, paper, download.signal);
        if (download.signal.aborted) return;
        if (paper) {
          fileUrl = URL.createObjectURL(data.type === "application/pdf" ? data : new Blob([data], {type: "application/pdf"}));
          setUrl(fileUrl);
        }
        const pdf = await import("pdfjs-dist");
        const bytes = new Uint8Array(await data.arrayBuffer());
        if (download.signal.aborted) return;
        pdf.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        task = pdf.getDocument({data: bytes});
        const loaded = await task.promise;
        if (!download.signal.aborted) setDoc(loaded);
      } catch {
        if (!download.signal.aborted) setError("Unable to open this document.");
      }
    }
    void open();
    return () => {
      download.abort();
      void task?.destroy();
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    };
  }, [client, path, paper, retry]);

  useEffect(() => {
    const surface = canvas.current;
    const viewport = surface?.parentElement;
    if (!doc || !surface || !viewport) return;
    let rendering: RenderTask | undefined;
    let current = 0;
    let lastWidth = 0;
    viewport.scrollTo(0, 0);
    const observer = new ResizeObserver(async ([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      if (!width || width === lastWidth) return;
      lastWidth = width;
      const version = ++current;
      rendering?.cancel();
      try {
        const sheet = await doc.getPage(page);
        if (current !== version) return;
        const scale = Math.min(width, 900) * zoom / sheet.getViewport({scale: 1}).width;
        const view = sheet.getViewport({scale});
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        surface.width = Math.floor(view.width * ratio);
        surface.height = Math.floor(view.height * ratio);
        surface.style.width = view.width + "px";
        surface.style.height = view.height + "px";
        rendering = sheet.render({canvas: surface, viewport: view, transform: [ratio, 0, 0, ratio, 0, 0]});
        await rendering.promise;
      } catch (e) {
        if (current === version && !(e instanceof Error && e.name === "RenderingCancelledException")) {
          setError("Could not display this page.");
        }
      }
    });
    observer.observe(viewport);
    return () => {
      current++;
      observer.disconnect();
      rendering?.cancel();
    };
  }, [doc, page, zoom]);

  const body = <div className="viewer-body">
    {!doc && !error && <SkeletonScreen label="Opening document…" layout="paper"/>}
    {error && <p role="alert">{error} <Button variant="outline" onClick={() => {
      setError(""); setUrl(""); setDoc(undefined); setRetry(n => n + 1);
    }}>Try again</Button></p>}
    <canvas ref={canvas} aria-label={`${title}, page ${page}`} />
  </div>;
  const pages = <>
    <Button variant="outline" aria-label="Previous page" disabled={!doc || page <= 1} onClick={() => setPage(n => n - 1)}>
      <ChevronLeft/> {!paper && "Previous"}
    </Button>
    <span aria-live="polite">{doc && `${page} / ${doc.numPages}`}</span>
    <Button variant="outline" aria-label="Next page" disabled={!doc || page >= doc.numPages} onClick={() => setPage(n => n + 1)}>
      {!paper && "Next"} <ChevronRight/>
    </Button>
  </>;

  if (paper) return <section className="test-paper test-panel" aria-label="Test paper">
    <div className="test-row test-tools">
      <h2>Test paper</h2>
      {url && <div className="test-actions">
        <a target="_blank" rel="noopener noreferrer" href={url}><Printer size={16}/> Open PDF to print</a>
        <a href={url} download={title + ".pdf"} aria-label="Download PDF" title="Download PDF"><Download size={17}/></a>
      </div>}
    </div>
    <div className="test-row test-tools">
      <div className="test-actions">{pages}</div>
      <div className="test-actions">
        <Button variant="outline" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(z => z - .5)}><ZoomOut/></Button>
        <span>{zoom * 100}%</span>
        <Button variant="outline" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => z + .5)}><ZoomIn/></Button>
      </div>
    </div>
    {body}
  </section>;

  return <div className="viewer" role="dialog" aria-modal="true" aria-label={`View ${title}`}>
    <div className="viewer-panel">
      <header>
        <div><strong>{title}</strong><small>{doc ? `Page ${page} of ${doc.numPages}` : "Opening document…"}</small></div>
        <button aria-label="Close document" onClick={onClose}><X size={22}/></button>
      </header>
      {body}
      <footer>{pages}</footer>
    </div>
  </div>;
}
