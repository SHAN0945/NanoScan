"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import ResultView from "@/components/ResultView";
import type { PredictResponse } from "@/lib/types";

const MAX_MB = 8;            // largest file a user may pick
const MAX_SIDE = 2048;       // larger images are downscaled in the browser before upload
const MAX_UPLOAD_MB = 4;     // Vercel functions accept request bodies up to ~4.5 MB

/** Downscale an image so its longest side is at most MAX_SIDE (keeps small images untouched). */
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/png")
  );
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

export default function UploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [template, setTemplate] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);

  const previewUrl = useObjectUrl(file);
  const templateUrl = useObjectUrl(template);

  const pick = (setter: (f: File | null) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    if (f && f.size > MAX_MB * 1024 * 1024) {
      setErr(`File is larger than ${MAX_MB} MB.`);
      return;
    }
    setter(f);
    setErr(null);
    setResult(null);
  };

  const run = async () => {
    if (!file) return setErr("Please upload a board image first.");
    setLoading(true);
    setErr(null);
    setResult(null);
    try {
      // Both images must be scaled identically so they stay pixel-aligned.
      const [a, b] = await Promise.all([shrink(file), template ? shrink(template) : Promise.resolve(null)]);
      if (a.size + (b?.size ?? 0) > MAX_UPLOAD_MB * 1024 * 1024) {
        return setErr(`Images are too large to upload together (max ${MAX_UPLOAD_MB} MB combined).`);
      }
      const fd = new FormData();
      fd.append("file", a, "board.png");
      if (b) fd.append("template", b, "template.png");
      const res = await fetch("/api/pcb/predict", { method: "POST", body: fd, cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) return setErr(json?.error || `Request failed (HTTP ${res.status})`);
      setResult(json as PredictResponse);
    } catch {
      setErr("Server not reachable. Is the inference service running?");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.topbar}>
        <div>
          <h1 style={styles.title}>NanoScan Inspection</h1>
          <p style={styles.subtitle}>
            Upload a PCB image and a defect-free reference of the same board. NanoScan aligns them,
            localizes every difference and classifies each defect with a ResNet-18 + XGBoost model.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={() => router.push("/dashboard")} style={styles.navBtn}>Sample Boards</button>
          <button onClick={() => signOut({ callbackUrl: "/login" })} style={styles.logoutBtn}>Logout</button>
        </div>
      </div>

      <div style={styles.body}>
        <aside style={styles.sidebar}>
          <Picker step="1" title="Board under inspection" required file={file} url={previewUrl} onChange={pick(setFile)} />
          <Picker step="2" title="Reference (golden) board" file={template} url={templateUrl} onChange={pick(setTemplate)}
                  note="Needed for full boards. Optional if you upload a single cropped defect (≤160 px)." />

          <button onClick={run} disabled={!file || loading}
                  style={{ ...styles.primaryBtn, opacity: file && !loading ? 1 : 0.5, cursor: file && !loading ? "pointer" : "not-allowed" }}>
            {loading ? "Running inference…" : "Run Model"}
          </button>
          {err && <div style={styles.errorBox}>{err}</div>}
        </aside>

        <main style={styles.main}>
          {result ? (
            <ResultView result={result} inputUrl={previewUrl} />
          ) : (
            <div style={styles.placeholder}>
              {loading ? "Analysing board…" : <>Upload images and click <b>&nbsp;Run Model&nbsp;</b> to see detections, close-ups and Grad-CAM.</>}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function Picker(props: {
  step: string; title: string; required?: boolean; note?: string;
  file: File | null; url: string | null; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h2 style={styles.sectionTitle}>
        {props.step}. {props.title} {props.required ? "" : <span style={{ color: "#64748b" }}>(optional)</span>}
      </h2>
      {props.note && <p style={styles.sectionSubtitle}>{props.note}</p>}
      <label style={styles.uploadBox}>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" onChange={props.onChange} style={{ display: "none" }} />
        {props.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={props.url} alt={props.title} style={styles.thumb} />
        ) : (
          <>
            <div style={{ fontWeight: 800 }}>Click to upload</div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>JPG / PNG / WEBP / BMP, up to {MAX_MB} MB</div>
          </>
        )}
      </label>
      {props.file && <div style={styles.fileMeta}>{props.file.name} • {Math.round(props.file.size / 1024)} KB</div>}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "#070b14", color: "#e5e7eb", fontFamily: "system-ui, sans-serif" },
  topbar: { padding: "18px 22px", borderBottom: "1px solid #1f2937", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20 },
  title: { margin: 0, fontSize: 22, fontWeight: 800, color: "#67e8f9" },
  subtitle: { marginTop: 6, fontSize: 13, color: "#9ca3af", maxWidth: 760, lineHeight: 1.5 },
  navBtn: { padding: "8px 14px", borderRadius: 10, border: "1px solid #0ea5e9", background: "#0ea5e9", color: "#051923", fontWeight: 800, cursor: "pointer" },
  logoutBtn: { padding: "8px 14px", borderRadius: 10, border: "1px solid #7f1d1d", background: "#450a0a", color: "#fecaca", fontWeight: 700, cursor: "pointer" },
  body: { display: "grid", gridTemplateColumns: "320px 1fr" },
  sidebar: { padding: 14, borderRight: "1px solid #1f2937" },
  sectionTitle: { fontSize: 14, fontWeight: 700, margin: 0 },
  sectionSubtitle: { fontSize: 12, color: "#94a3b8", marginTop: 6, lineHeight: 1.4 },
  uploadBox: { marginTop: 10, display: "block", border: "1px dashed #334155", borderRadius: 12, padding: 14, background: "#0b1220", cursor: "pointer", textAlign: "center" },
  thumb: { width: "100%", maxHeight: 180, objectFit: "contain", borderRadius: 8 },
  fileMeta: { fontSize: 12, color: "#9ca3af", marginTop: 6 },
  primaryBtn: { marginTop: 4, width: "100%", padding: "10px 12px", borderRadius: 12, border: "1px solid #0ea5e9", background: "#0ea5e9", color: "#051923", fontWeight: 800 },
  errorBox: { marginTop: 10, border: "1px solid #7f1d1d", background: "#2b0b0b", padding: 12, borderRadius: 12, color: "#fecaca", fontWeight: 600, fontSize: 13 },
  main: { padding: 18 },
  placeholder: { height: 400, display: "grid", placeItems: "center", color: "#94a3b8", fontSize: 14, border: "1px dashed #1f2937", borderRadius: 16 },
};
