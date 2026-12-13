"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import Logo from "@/components/Logo";
import { DEFECT_CLASSES } from "@/lib/defects";

const METRICS = [
  { v: "99.2%", l: "classification accuracy on held-out test boards" },
  { v: "94.4%", l: "of annotated defects found (with a reference image)" },
  { v: "6", l: "defect types recognised" },
  { v: "~0.5 s", l: "per board on a CPU" },
];

const STEPS = [
  { n: "1", t: "Upload a board image", d: "Add a photo or scan of the board. A defect-free reference of the same design is optional, but makes detection more precise." },
  { n: "2", t: "NanoScan finds defects", d: "Suspicious regions are located, then a ResNet-18 + XGBoost model names each defect and scores its confidence." },
  { n: "3", t: "Review and repair", d: "Inspect each defect with a close-up and a Grad-CAM heatmap, and get repair advice for it." },
];

export default function LandingPage() {
  const { status } = useSession();
  const signedIn = status === "authenticated";

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Logo />
          <div className="topbar-right">
            {signedIn ? (
              <Link href="/sample" className="btn btn-primary btn-sm">Open NanoScan</Link>
            ) : (
              <>
                <Link href="/login" className="btn btn-ghost btn-sm">Sign in</Link>
                <Link href="/signup" className="btn btn-primary btn-sm">Create account</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="hero">
          <div>
            <span className="badge badge-accent">PCB defect detection</span>
            <h1 style={{ marginTop: 16 }}>
              Find defects on circuit boards <em>in seconds</em>
            </h1>
            <p className="lead">
              Upload an image of a printed circuit board. NanoScan marks every defect, names its type and shows
              what the model looked at, so you can decide what to repair.
            </p>
            <div className="hero-ctas">
              <Link href="/sample" className="btn btn-primary btn-lg">Inspect a board</Link>
              <Link href="/dashboard" className="btn btn-secondary btn-lg">Try sample boards</Link>
            </div>
          </div>

          <div className="card hero-visual">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hero-detection.png" alt="A circuit board with five defects outlined in colour" width={640} height={640} />
            <div className="caption">
              <span>Model output on a held-out test board</span>
              <span>5 of 5 defects found</span>
            </div>
          </div>
        </section>

        <section className="section">
          <h2>How it works</h2>
          <div className="steps">
            {STEPS.map((s) => (
              <div key={s.n} className="card step">
                <span className="step-num">{s.n}</span>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section">
          <h2>Measured, not promised</h2>
          <p>Evaluated on the DeepPCB test split: 499 boards and 3,140 defects never used in training.</p>
          <div className="metrics">
            {METRICS.map((m) => (
              <div key={m.v} className="card metric">
                <div className="v">{m.v}</div>
                <div className="l">{m.l}</div>
              </div>
            ))}
          </div>
          <div className="legend" style={{ marginTop: 18 }}>
            {DEFECT_CLASSES.map((c) => (
              <span key={c.key}><i className="dot" style={{ background: c.color }} />{c.label}</span>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <div>
          <span>NanoScan</span>
          <span>Trained on the DeepPCB dataset</span>
        </div>
      </footer>
    </>
  );
}
