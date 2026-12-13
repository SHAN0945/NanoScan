"use client";

import { useEffect, useRef, useState } from "react";
import AppHeader from "@/components/AppHeader";
import RepairAdvice from "@/components/RepairAdvice";
import ResultView from "@/components/ResultView";
import type { Defect, PredictResponse } from "@/lib/types";

const MAX_MB = 8;             // largest file a user may pick
const MAX_SIDE = 2048;        // larger images are downscaled in the browser before upload
const MAX_UPLOAD_MB = 4;      // Vercel functions accept request bodies up to ~4.5 MB
const ACCEPT = "image/png,image/jpeg,image/webp,image/bmp";

/** Downscale so the longest side is at most MAX_SIDE, and re-encode if needed to fit the upload limit. */
async function prepare(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const encode = (type: string, q?: number) =>
    new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("encode failed"))), type, q));
  const png = await encode("image/png");
  return png.size < 2 * 1024 * 1024 ? png : encode("image/jpeg", 0.92);
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

export default function InspectPage() {
  const [file, setFile] = useState<File | null>(null);
  const [template, setTemplate] = useState<File | null>(null);
  const [showRef, setShowRef] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [selected, setSelected] = useState<Defect | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const previewUrl = useObjectUrl(file);
  const templateUrl = useObjectUrl(template);

  const accept = (setter: (f: File | null) => void) => (f: File | null) => {
    setErr(null);
    if (f && !f.type.startsWith("image/")) return setErr("That file isn't an image. Use JPG, PNG, WEBP or BMP.");
    if (f && f.size > MAX_MB * 1024 * 1024) return setErr(`That image is larger than ${MAX_MB} MB.`);
    setter(f);
    setResult(null);
    setSelected(null);
  };

  const useExample = async () => {
    setLoadingExample(true);
    setErr(null);
    try {
      const get = async (kind: string) => {
        const r = await fetch(`/api/pcb/samples/img01/${kind}`);
        if (!r.ok) throw new Error();
        return new File([await r.blob()], `example_${kind}.jpg`, { type: "image/jpeg" });
      };
      setFile(await get("test"));
      setTemplate(null);
      setShowRef(false);
      setResult(null);
    } catch {
      setErr("Couldn't load the example board. Is the inference service running?");
    } finally {
      setLoadingExample(false);
    }
  };

  const run = async () => {
    if (!file) return setErr("Add a board image first.");
    setLoading(true);
    setErr(null);
    setResult(null);
    setSelected(null);
    try {
      const ref = showRef ? template : null;
      const [a, b] = await Promise.all([prepare(file), ref ? prepare(ref) : Promise.resolve(null)]);
      if (a.size + (b?.size ?? 0) > MAX_UPLOAD_MB * 1024 * 1024) {
        return setErr(`The images are too large to upload together (max ${MAX_UPLOAD_MB} MB combined). Try a smaller image.`);
      }
      const fd = new FormData();
      fd.append("file", a, a.type === "image/jpeg" ? "board.jpg" : "board.png");
      if (b) fd.append("template", b, b.type === "image/jpeg" ? "reference.jpg" : "reference.png");
      const res = await fetch("/api/pcb/predict", { method: "POST", body: fd, cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (res.status === 401) return setErr("Your session has expired. Refresh the page and sign in again.");
      if (!res.ok) return setErr(json?.error || `Inspection failed (HTTP ${res.status}).`);
      setResult(json as PredictResponse);
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setErr("Couldn't reach the server. Check that the inference service is running and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AppHeader />
      <main className="page">
        <div className="page-head">
          <div>
            <h1 className="page-title">Inspect a board</h1>
            <p className="page-sub">
              Upload an image of a PCB and NanoScan will outline every defect it finds and name its type.
              Works best on top-down, evenly lit images where copper and substrate contrast clearly.
            </p>
          </div>
        </div>

        <div className="workspace">
          <aside>
            <div className="card card-pad">
              <div className="step-label"><span className="step-num">1</span>Board image</div>
              <p className="step-hint">The board you want to inspect.</p>
              <Dropzone file={file} url={previewUrl} onFile={accept(setFile)} label="board image" />
              {!file && (
                <button className="link-btn" style={{ marginTop: 10 }} onClick={useExample} disabled={loadingExample}>
                  {loadingExample ? "Loading example…" : "No image handy? Use an example board"}
                </button>
              )}
            </div>

            <div className="card card-pad">
              <div className="step-label">
                <span className="step-num">2</span>Reference image <span className="faint" style={{ fontWeight: 500 }}>(optional)</span>
              </div>
              <p className="step-hint">
                A defect-free board of the same design. With it, NanoScan compares the two images directly, which finds
                more defects with fewer false alarms.
              </p>
              {showRef ? (
                <>
                  <Dropzone file={template} url={templateUrl} onFile={accept(setTemplate)} label="reference image" />
                  <button className="link-btn" style={{ marginTop: 10 }} onClick={() => { setShowRef(false); setTemplate(null); setResult(null); }}>
                    Don&apos;t use a reference
                  </button>
                </>
              ) : (
                <button className="btn btn-secondary btn-sm" onClick={() => setShowRef(true)}>Add reference image</button>
              )}
            </div>

            <button className="btn btn-primary btn-lg btn-block" onClick={run} disabled={!file || loading}>
              {loading ? <><span className="spinner" /> Inspecting…</> : "Find defects"}
            </button>
            {err && <div className="alert alert-error" role="alert">{err}</div>}
          </aside>

          <section ref={resultsRef} style={{ minWidth: 0, scrollMarginTop: 80 }} aria-live="polite">
            {result ? (
              <>
                <ResultView result={result} inputUrl={previewUrl} onSelect={setSelected} />
                <RepairAdvice defect={selected} />
              </>
            ) : loading ? (
              <div className="empty-state">
                <span className="spinner" style={{ width: 28, height: 28, color: "var(--accent)" }} />
                <h3>Inspecting your board</h3>
                <p>Locating suspicious regions and classifying each one. This usually takes a few seconds.</p>
              </div>
            ) : (
              <div className="empty-state">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-5-5L5 21" />
                </svg>
                <h3>Results will appear here</h3>
                <p>Add a board image and select <b>Find defects</b>.</p>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function Dropzone({ file, url, onFile, label }: {
  file: File | null; url: string | null; onFile: (f: File | null) => void; label: string;
}) {
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <label
        className={`dropzone${drag ? " drag" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0] ?? null); }}
      >
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" aria-label={`Choose ${label}`}
               onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`Selected ${label}`} />
        ) : (
          <>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden style={{ color: "var(--text-muted)" }}>
              <path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
            </svg>
            <span className="dropzone-title">Drop an image or click to browse</span>
            <span className="dropzone-sub">JPG, PNG, WEBP or BMP · up to {MAX_MB} MB</span>
          </>
        )}
      </label>
      {file && (
        <div className="file-row">
          <span>{file.name} · {Math.round(file.size / 1024)} KB</span>
          <button className="link-btn" onClick={() => input.current?.click()}>Replace</button>
        </div>
      )}
    </>
  );
}
