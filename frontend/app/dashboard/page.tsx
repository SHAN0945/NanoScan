"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import ResultView from "@/components/ResultView";
import type { Defect, PredictResponse, SampleInfo } from "@/lib/types";

type RepairAdvice = {
  repairable: boolean;
  worthRepairing: boolean;
  estimatedCostINR: number;
  estimatedTimeHours: number;
  riskLevel: "low" | "medium" | "high";
  recommendation: string;
  notes: string[];
};

export default function Dashboard() {
  const router = useRouter();

  const [samples, setSamples] = useState<SampleInfo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [result, setResult] = useState<PredictResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [advice, setAdvice] = useState<RepairAdvice | null>(null);
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [adviceErr, setAdviceErr] = useState<string | null>(null);
  const [adviceFor, setAdviceFor] = useState<Defect | null>(null);
  const adviceCache = useRef(new Map<string, RepairAdvice>());

  const fetchAdvice = useCallback(async (d: Defect) => {
    setAdviceFor(d);
    setAdviceErr(null);
    const key = `${d.class}`;
    const cached = adviceCache.current.get(key);
    if (cached) return setAdvice(cached);

    setAdvice(null);
    setAdviceLoading(true);
    try {
      const res = await fetch("/api/repair-advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ defectId: d.defectId, label: d.label, confidence: d.confidence }),
      });
      const json = await res.json();
      if (!res.ok) return setAdviceErr(json?.detail ? `${json.error}: ${json.detail}` : json?.error || "Gemini call failed");
      adviceCache.current.set(key, json);
      setAdvice(json);
    } catch {
      setAdviceErr("Gemini server not reachable / API error");
    } finally {
      setAdviceLoading(false);
    }
  }, []);

  const loadResult = useCallback(async (id: string) => {
    setSelectedId(id);
    setLoading(true);
    setErr(null);
    setResult(null);
    setAdvice(null);
    setAdviceErr(null);
    setAdviceFor(null);
    try {
      const res = await fetch(`/api/pcb/samples/${id}/predict`, { method: "POST", cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) return setErr(json?.error || `Inference failed (HTTP ${res.status})`);
      setResult(json as PredictResponse);
    } catch {
      setErr("Server not reachable / API error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/pcb/samples", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) return setErr(json?.error || "Could not load samples");
        setSamples(json);
        if (json.length) loadResult(json[0].id);
      } catch {
        setErr("Inference service not reachable");
      }
    })();
  }, [loadResult]);

  return (
    <div style={styles.page}>
      <div style={styles.topbar}>
        <div>
          <h1 style={styles.title}>NanoScan Dashboard</h1>
          <p style={styles.subtitle}>
            Live inference on held-out DeepPCB test boards, with ground truth for comparison and
            <b> repair advice (Gemini)</b> for the selected defect.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button onClick={() => router.push("/sample")} style={styles.navBtn}>Upload Your Own</button>
          <button onClick={() => signOut({ callbackUrl: "/login" })} style={styles.logoutBtn}>Logout</button>
        </div>
      </div>

      <div style={styles.body}>
        <aside style={styles.sidebar}>
          <div style={styles.sidebarHeader}>
            <div>
              <h2 style={styles.sectionTitle}>Sample Boards ({samples.length})</h2>
              <p style={styles.sectionSubtitle}>Click a board to run the model.</p>
            </div>
            <div style={styles.pill}>Live</div>
          </div>

          <div style={styles.grid}>
            {samples.map((s) => (
              <button key={s.id} onClick={() => loadResult(s.id)} disabled={loading}
                      style={{ ...styles.thumbBtn, outline: selectedId === s.id ? "2px solid rgba(34,211,238,0.9)" : "1px solid #243042" }}>
                <div style={styles.thumbImageWrap}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/pcb/samples/${s.id}/test`} alt={s.id} loading="lazy" style={styles.thumbImg} />
                </div>
                <div style={styles.thumbLabelRow}>
                  <span style={styles.thumbLabel}>{s.id}</span>
                  <span style={styles.thumbCount}>{s.groundTruth.length} defects</span>
                </div>
              </button>
            ))}
          </div>
        </aside>

        <main style={styles.main}>
          {loading && <div style={styles.infoBox}>Running inference on <b>{selectedId}</b>…</div>}
          {err && <div style={styles.errorBox}>{err}</div>}

          {result && selectedId && (
            <>
              <ResultView result={result} inputUrl={`/api/pcb/samples/${selectedId}/test`} onSelect={fetchAdvice} />

              {result.groundTruth && <GroundTruthCard result={result} />}

              <div style={{ marginTop: 16 }}>
                <div style={styles.sectionHeaderRow}>
                  <h3 style={styles.sectionHeader}>
                    Repair Advice (Gemini){adviceFor ? `: ${adviceFor.label}` : ""}
                  </h3>
                  <button style={styles.retryBtn} disabled={adviceLoading || !adviceFor}
                          onClick={() => { if (adviceFor) { adviceCache.current.delete(adviceFor.class); fetchAdvice(adviceFor); } }}>
                    {adviceLoading ? "Generating…" : "Regenerate"}
                  </button>
                </div>

                {adviceLoading && <div style={styles.infoBox}>Generating repair advice using Gemini…</div>}
                {adviceErr && <div style={styles.errorBox}><b>Gemini call failed:</b> {adviceErr}</div>}

                {advice && (
                  <div style={styles.adviceGrid}>
                    <div style={styles.card}>
                      <div style={styles.cardLabel}>Repairable</div>
                      <div style={styles.cardValueGreen}>{advice.repairable ? "Yes" : "No"}</div>
                      <div style={styles.cardSmall}>Risk: {advice.riskLevel}</div>
                    </div>
                    <div style={styles.card}>
                      <div style={styles.cardLabel}>Worth Repairing</div>
                      <div style={styles.cardValueYellow}>{advice.worthRepairing ? "Yes" : "No"}</div>
                      <div style={styles.cardSmall}>Decision support</div>
                    </div>
                    <div style={styles.card}>
                      <div style={styles.cardLabel}>Estimated Cost</div>
                      <div style={styles.cardValueCyan}>₹{advice.estimatedCostINR}</div>
                      <div style={styles.cardSmall}>~{advice.estimatedTimeHours} hrs</div>
                    </div>
                    <div style={{ ...styles.card, gridColumn: "1 / -1" }}>
                      <div style={styles.cardLabel}>Recommendation</div>
                      <div style={{ marginTop: 10, fontWeight: 800, fontSize: 14 }}>{advice.recommendation}</div>
                      <ul style={styles.notesList}>{advice.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/** Compare predictions with the dataset annotations (a prediction matches if its centre lies in a GT box). */
function GroundTruthCard({ result }: { result: PredictResponse }) {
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
    <div style={styles.metaCard}>
      <div style={styles.sectionHeader}>Ground truth check</div>
      <div style={styles.metaRow}>
        <div><b>Annotated defects:</b> {gt.length}</div>
        <div><b>Localized:</b> {found}/{gt.length}</div>
        <div><b>Correct class:</b> {correct}/{gt.length}</div>
      </div>
      <div style={styles.gtList}>
        {rows.map(({ g, match, correct }, i) => (
          <span key={i} style={{ ...styles.gtChip, borderColor: correct ? "#22c55e" : match ? "#eab308" : "#ef4444" }}>
            {g.label}{match && !correct ? ` → predicted ${match.label}` : !match ? " (missed)" : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { minHeight: "100vh", background: "radial-gradient(1200px 600px at 30% -10%, #0b2240 0%, #070b14 55%)", color: "#e5e7eb", fontFamily: "system-ui, sans-serif" },
  topbar: { padding: "18px 22px", borderBottom: "1px solid rgba(148,163,184,0.18)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20 },
  title: { fontSize: 22, fontWeight: 900, color: "#67e8f9", margin: 0 },
  subtitle: { fontSize: 13, color: "#9ca3af", marginTop: 6, lineHeight: 1.4 },
  navBtn: { padding: "9px 14px", borderRadius: 12, border: "1px solid rgba(14,165,233,0.7)", background: "linear-gradient(180deg, #0ea5e9, #0284c7)", color: "#04131d", fontWeight: 900, cursor: "pointer" },
  logoutBtn: { padding: "9px 14px", borderRadius: 12, border: "1px solid rgba(239,68,68,0.35)", background: "linear-gradient(180deg, #450a0a, #220606)", color: "#fecaca", fontWeight: 800, cursor: "pointer" },
  body: { display: "grid", gridTemplateColumns: "340px 1fr" },
  sidebar: { padding: 14, borderRight: "1px solid rgba(148,163,184,0.18)", background: "rgba(6,10,18,0.55)" },
  sidebarHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 10 },
  pill: { fontSize: 12, padding: "7px 10px", borderRadius: 999, border: "1px solid rgba(34,197,94,0.4)", color: "#86efac" },
  sectionTitle: { fontSize: 14, fontWeight: 800, margin: 0, color: "#e2e8f0" },
  sectionSubtitle: { fontSize: 12, color: "#94a3b8", marginTop: 6 },
  grid: { marginTop: 10, display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 },
  thumbBtn: { borderRadius: 14, padding: 8, cursor: "pointer", background: "linear-gradient(180deg, rgba(11,18,32,0.95), rgba(6,10,18,0.8))" },
  thumbImageWrap: { aspectRatio: "1 / 1", borderRadius: 10, overflow: "hidden", border: "1px solid rgba(148,163,184,0.18)", background: "#000" },
  thumbImg: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
  thumbLabelRow: { marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 },
  thumbLabel: { fontSize: 12, color: "#cbd5e1", fontWeight: 700 },
  thumbCount: { fontSize: 11, color: "#94a3b8" },
  main: { padding: 18 },
  infoBox: { border: "1px solid rgba(148,163,184,0.18)", padding: 14, borderRadius: 14, marginBottom: 10, background: "rgba(11,18,32,0.75)" },
  errorBox: { border: "1px solid rgba(239,68,68,0.35)", background: "rgba(43,11,11,0.85)", padding: 14, borderRadius: 14, marginBottom: 10, color: "#fecaca" },
  card: { border: "1px solid rgba(148,163,184,0.18)", padding: 14, borderRadius: 16, background: "linear-gradient(180deg, rgba(11,18,32,0.9), rgba(6,10,18,0.75))" },
  cardLabel: { fontSize: 12, color: "#94a3b8", fontWeight: 700 },
  cardSmall: { fontSize: 12, color: "#9ca3af", marginTop: 8 },
  cardValueCyan: { fontSize: 18, fontWeight: 900, color: "#67e8f9", marginTop: 8 },
  cardValueGreen: { fontSize: 18, fontWeight: 900, color: "#86efac", marginTop: 8 },
  cardValueYellow: { fontSize: 18, fontWeight: 900, color: "#fde047", marginTop: 8 },
  metaCard: { marginTop: 14, border: "1px solid rgba(148,163,184,0.18)", padding: 14, borderRadius: 16, background: "rgba(11,18,32,0.7)" },
  metaRow: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 13, marginTop: 10 },
  gtList: { display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 },
  gtChip: { fontSize: 12, padding: "5px 10px", borderRadius: 999, border: "1px solid", color: "#e5e7eb" },
  sectionHeaderRow: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 },
  sectionHeader: { fontSize: 14, fontWeight: 900, margin: 0, color: "#cbd5e1" },
  retryBtn: { padding: "9px 12px", borderRadius: 12, border: "1px solid rgba(148,163,184,0.25)", background: "rgba(11,18,32,0.8)", color: "#e5e7eb", fontWeight: 900, cursor: "pointer" },
  adviceGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 },
  notesList: { marginTop: 10, color: "#9ca3af", lineHeight: 1.6, paddingLeft: 18, fontSize: 13 },
};
