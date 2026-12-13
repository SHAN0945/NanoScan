"use client";

import { useEffect, useState } from "react";
import { DEFECT_CLASSES, defectColor } from "@/lib/defects";
import type { Defect, PredictResponse } from "@/lib/types";

type Props = {
  result: PredictResponse;
  inputUrl?: string | null;
  onSelect?: (defect: Defect) => void;
};

const MODE_LABEL: Record<PredictResponse["mode"], string> = {
  template: "Compared with reference",
  selfref: "Single image (no reference)",
  patch: "Single defect close-up",
};

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Detection results: summary, annotated board, defect list, close-up, Grad-CAM and class scores. */
export default function ResultView({ result, inputUrl, onSelect }: Props) {
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState<"detections" | "original">("detections");

  useEffect(() => { setSelected(0); setView("detections"); }, [result]);

  const defect: Defect | undefined = result.defects[selected];
  useEffect(() => {
    if (defect && onSelect) onSelect(defect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defect]);

  const ms = Math.round(result.timingMs.localize + result.timingMs.classify);
  const boardUrl = view === "original" && inputUrl ? inputUrl : result.bboxUrl;

  return (
    <div>
      <div className="stats">
        <Stat label="Defects found" value={String(result.defectCount)}
              sub={result.defectCount ? undefined : "Board looks clean"} />
        <Stat label="Selected" value={defect ? defect.label : "None"} sub={defect?.defectId}
              color={defect ? defectColor(defect.class) : undefined} />
        <Stat label="Confidence" value={defect ? pct(defect.confidence) : "–"}
              sub={defect && !defect.cnnAgrees ? "CNN and XGBoost disagree" : undefined} />
        <Stat label="Method" value={`${ms} ms`} sub={MODE_LABEL[result.mode]} />
      </div>

      {result.notice && <div className="alert alert-warn" style={{ marginTop: 12 }}>{result.notice}</div>}

      <div className="result-main">
        <div className="card card-pad">
          <div className="card-head">
            <h3 className="card-title">Board</h3>
            {inputUrl && (
              <div className="tabs" role="tablist" aria-label="Board view">
                <button className="tab" role="tab" aria-selected={view === "detections"} onClick={() => setView("detections")}>Detections</button>
                <button className="tab" role="tab" aria-selected={view === "original"} onClick={() => setView("original")}>Original</button>
              </div>
            )}
          </div>
          <div className="viewer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={boardUrl} alt={view === "original" ? "Uploaded board" : "Board with detected defects outlined"} />
          </div>
          <div className="legend" style={{ marginTop: 12 }}>
            {DEFECT_CLASSES.map((c) => (
              <span key={c.key}><i className="dot" style={{ background: c.color }} />{c.label}</span>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div className="card card-pad">
            <div className="card-head">
              <h3 className="card-title">Defects ({result.defects.length})</h3>
              {result.defects.length > 1 && <span className="faint" style={{ fontSize: 12 }}>Select one to inspect</span>}
            </div>
            {result.defects.length === 0 ? (
              <p className="muted" style={{ fontSize: 14 }}>No defects were detected on this board.</p>
            ) : (
              <ul className="defect-list">
                {result.defects.map((d, i) => (
                  <li key={d.defectId}>
                    <button className="defect-item" aria-pressed={i === selected} onClick={() => setSelected(i)}>
                      <i className="dot" style={{ background: defectColor(d.class) }} />
                      <span>
                        {d.label} <span className="id">{d.defectId}</span>
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }} className="muted">
                        <span className="conf-bar"><div style={{ width: pct(d.confidence) }} /></span>
                        {pct(d.confidence)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {defect && (
            <div className="card card-pad">
              <div className="card-head">
                <h3 className="card-title">{defect.label}</h3>
                <span className="badge mono">{defect.bbox.join(", ")}</span>
              </div>
              <div className="closeups">
                <figure className="closeup">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={defect.zoomUrl} alt={`Close-up of ${defect.label}`} />
                  <figcaption>Close-up</figcaption>
                </figure>
                <figure className="closeup">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={defect.gradcamUrl} alt="Grad-CAM heatmap" />
                  <figcaption>Grad-CAM: where the model looked</figcaption>
                </figure>
              </div>
              <div className="probs">
                {DEFECT_CLASSES.map((c) => {
                  const p = defect.probabilities[c.key] ?? 0;
                  return (
                    <div key={c.key} className="prob-row">
                      <span>{c.label}</span>
                      <span className="prob-track"><div style={{ width: pct(p), background: c.color }} /></span>
                      <span style={{ textAlign: "right" }}>{pct(p)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>Model: {result.model.type} · v{result.model.version}</p>
    </div>
  );
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={color ? { color } : undefined}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
