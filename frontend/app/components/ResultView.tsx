"use client";

import { useEffect, useState } from "react";
import type { Defect, PredictResponse } from "@/lib/types";

type Props = {
  result: PredictResponse;
  inputUrl?: string | null;
  onSelect?: (defect: Defect) => void;
};

/** Board-level detection view: annotated board, defect list, and zoom + Grad-CAM for the selected defect. */
export default function ResultView({ result, inputUrl, onSelect }: Props) {
  const [selected, setSelected] = useState(0);

  useEffect(() => setSelected(0), [result]);

  const defect = result.defects[selected];
  useEffect(() => {
    if (defect && onSelect) onSelect(defect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defect]);

  return (
    <div>
      <div style={s.summaryRow}>
        <Stat label="Defects found" value={String(result.defectCount)} color="#67e8f9" />
        <Stat label="Selected defect" value={defect ? defect.label : "None"} color="#86efac"
              sub={defect ? `ID ${defect.defectId}` : "Board looks clean"} />
        <Stat label="Confidence" value={defect ? `${Math.round(defect.confidence * 100)}%` : "-"} color="#fde047"
              sub={`${Math.round(result.timingMs.localize + result.timingMs.classify)} ms inference`} />
      </div>

      <div style={s.grid}>
        {inputUrl && (
          <Panel title="Input" tag="Original">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={inputUrl} alt="Input board" style={s.img} />
          </Panel>
        )}
        <Panel title="Detections" tag={result.mode === "template" ? "Template comparison" : "Patch mode"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={result.bboxUrl} alt="Detected defects" style={s.img} />
        </Panel>
        <Panel title="Zoomed" tag="Close-up">
          {defect ? <img src={defect.zoomUrl} alt="Zoomed defect" style={s.img} /> : <Empty />}
        </Panel>
        <Panel title="Grad-CAM" tag="Explainability">
          {defect ? <img src={defect.gradcamUrl} alt="Grad-CAM heatmap" style={s.img} /> : <Empty />}
        </Panel>
      </div>

      {result.defects.length > 0 && (
        <div style={s.tableWrap}>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>#</th><th style={s.th}>Defect</th><th style={s.th}>ID</th>
                <th style={s.th}>Confidence</th><th style={s.th}>Location (x1,y1,x2,y2)</th>
              </tr>
            </thead>
            <tbody>
              {result.defects.map((d, i) => (
                <tr key={d.defectId} onClick={() => setSelected(i)}
                    style={{ ...s.tr, background: i === selected ? "rgba(34,211,238,0.12)" : "transparent" }}>
                  <td style={s.td}>{d.index}</td>
                  <td style={s.td}>{d.label}</td>
                  <td style={s.td}>{d.defectId}</td>
                  <td style={s.td}>{Math.round(d.confidence * 100)}%</td>
                  <td style={{ ...s.td, fontFamily: "monospace" }}>{d.bbox.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={s.hint}>Click a row to inspect that defect. Model: {result.model.type} (v{result.model.version})</div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, color, sub }: { label: string; value: string; color: string; sub?: string }) {
  return (
    <div style={s.card}>
      <div style={s.cardLabel}>{label}</div>
      <div style={{ ...s.cardValue, color }}>{value}</div>
      {sub && <div style={s.cardSmall}>{sub}</div>}
    </div>
  );
}

function Panel({ title, tag, children }: { title: string; tag: string; children: React.ReactNode }) {
  return (
    <div style={s.card}>
      <div style={s.panelHead}>
        <h3 style={s.panelTitle}>{title}</h3>
        <span style={s.tag}>{tag}</span>
      </div>
      <div style={s.imgWrap}>{children}</div>
    </div>
  );
}

const Empty = () => <div style={s.empty}>No defect selected</div>;

const s: Record<string, React.CSSProperties> = {
  summaryRow: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginTop: 14 },
  card: {
    border: "1px solid rgba(148,163,184,0.18)", padding: 14, borderRadius: 16,
    background: "linear-gradient(180deg, rgba(11,18,32,0.9), rgba(6,10,18,0.75))",
  },
  cardLabel: { fontSize: 12, color: "#94a3b8", fontWeight: 700 },
  cardValue: { fontSize: 18, fontWeight: 900, marginTop: 8 },
  cardSmall: { fontSize: 12, color: "#9ca3af", marginTop: 8 },
  panelHead: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  panelTitle: { fontSize: 13, fontWeight: 900, margin: 0, color: "#e2e8f0" },
  tag: { fontSize: 11, padding: "5px 10px", borderRadius: 999, border: "1px solid rgba(148,163,184,0.18)", color: "#cbd5e1" },
  imgWrap: { aspectRatio: "1 / 1", borderRadius: 12, overflow: "hidden", background: "#000", border: "1px solid rgba(148,163,184,0.18)" },
  img: { width: "100%", height: "100%", objectFit: "contain", display: "block", imageRendering: "pixelated" },
  empty: { height: "100%", display: "grid", placeItems: "center", color: "#94a3b8", fontSize: 13 },
  tableWrap: { marginTop: 14, border: "1px solid rgba(148,163,184,0.18)", borderRadius: 16, padding: 14, background: "rgba(11,18,32,0.7)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", color: "#94a3b8", fontWeight: 700, padding: "6px 8px", borderBottom: "1px solid rgba(148,163,184,0.18)" },
  tr: { cursor: "pointer" },
  td: { padding: "8px", borderBottom: "1px solid rgba(148,163,184,0.08)", color: "#e5e7eb" },
  hint: { marginTop: 8, fontSize: 12, color: "#94a3b8" },
};
