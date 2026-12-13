"use client";

import { useCallback, useEffect, useState } from "react";
import AppHeader from "@/components/AppHeader";
import RepairAdvice from "@/components/RepairAdvice";
import ResultView from "@/components/ResultView";
import { defectColor } from "@/lib/defects";
import type { Defect, PredictResponse, SampleInfo } from "@/lib/types";

export default function SampleBoardsPage() {
  const [samples, setSamples] = useState<SampleInfo[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Defect | null>(null);

  const run = useCallback(async (id: string) => {
    setSelectedId(id);
    setLoading(true);
    setErr(null);
    setResult(null);
    setSelected(null);
    try {
      const res = await fetch(`/api/pcb/samples/${id}/predict`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) return setErr(json?.error || `Inspection failed (HTTP ${res.status}).`);
      setResult(json as PredictResponse);
    } catch {
      setErr("Couldn't reach the server. Check that the inference service is running.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/pcb/samples", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!res.ok) return setErr(json?.error || "Couldn't load the sample boards.");
        setSamples(json);
        if (json.length) run(json[0].id);
      } catch {
        setErr("Couldn't reach the inference service. Check that it is running.");
      }
    })();
  }, [run]);

  return (
    <>
      <AppHeader />
      <main className="page">
        <div className="page-head">
          <div>
            <h1 className="page-title">Sample boards</h1>
            <p className="page-sub">
              Twenty boards from the DeepPCB test set that the model never saw during training. Pick one to run the
              model and compare its findings with the expert annotations.
            </p>
          </div>
        </div>

        <div className="workspace">
          <aside>
            <div className="card card-pad">
              <div className="card-head">
                <h2 className="card-title">Boards</h2>
                {samples && <span className="faint" style={{ fontSize: 12 }}>{samples.length} available</span>}
              </div>
              <div className="board-grid">
                {samples === null && !err
                  ? Array.from({ length: 12 }, (_, i) => <div key={i} className="skeleton" style={{ aspectRatio: "1" }} />)
                  : samples?.map((s, i) => (
                      <button key={s.id} className="board-btn" aria-pressed={selectedId === s.id}
                              onClick={() => run(s.id)} disabled={loading} title={`Board ${i + 1}: ${s.groundTruth.length} annotated defects`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/pcb/samples/${s.id}/test`} alt={`Sample board ${i + 1}`} loading="lazy" />
                        <span>#{i + 1} · {s.groundTruth.length}</span>
                      </button>
                    ))}
              </div>
              <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>Number = annotated defects on the board.</p>
            </div>
          </aside>

          <section style={{ minWidth: 0 }} aria-live="polite">
            {err && <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>{err}</div>}
            {loading && (
              <div className="empty-state">
                <span className="spinner" style={{ width: 28, height: 28, color: "var(--accent)" }} />
                <h3>Inspecting board</h3>
              </div>
            )}
            {result && selectedId && (
              <>
                <ResultView result={result} inputUrl={`/api/pcb/samples/${selectedId}/test`} onSelect={setSelected} />
                {result.groundTruth && <GroundTruth result={result} />}
                <RepairAdvice defect={selected} />
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

/** Compare predictions with the dataset annotations (a prediction matches if its centre lies in an annotated box). */
function GroundTruth({ result }: { result: PredictResponse }) {
  const gt = result.groundTruth ?? [];
  const inside = (b: number[], g: number[]) => {
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    return g[0] <= cx && cx <= g[2] && g[1] <= cy && cy <= g[3];
  };
  const rows = gt.map((g) => {
    const match = result.defects.find((d) => inside(d.bbox, g.bbox));
    return { g, match, correct: match?.class === g.class };
  });
  const found = rows.filter((r) => r.match).length;
  const correct = rows.filter((r) => r.correct).length;

  return (
    <section className="card card-pad" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h3 className="card-title">Compared with expert annotations</h3>
        <span className="badge">{found}/{gt.length} found · {correct}/{gt.length} correct type</span>
      </div>
      <div className="gt-chips">
        {rows.map(({ g, match, correct }, i) => (
          <span key={i} className="gt-chip"
                style={{ borderColor: correct ? "var(--success)" : match ? "var(--warning)" : "var(--danger)" }}>
            <i className="dot" style={{ background: defectColor(g.class) }} />
            {g.label}
            <span className="faint">{correct ? "✓" : match ? `→ predicted ${match.label}` : "missed"}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
