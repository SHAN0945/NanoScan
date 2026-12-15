"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "next-auth/react";
import Logo from "@/components/Logo";
import UserMenu from "@/components/UserMenu";
import { DEFECT_CLASSES } from "@/lib/defects";

const TECH = ["DeepPCB", "ResNet-18", "XGBoost", "Grad-CAM", "FastAPI", "Next.js"];

const DEFECT_TEXT: Record<string, string> = {
  open: "A break in a copper trace, so the circuit is no longer connected.",
  short: "Stray copper joins two traces that should stay separate.",
  mousebite: "Small bites eaten out of a trace edge that weaken the track.",
  spur: "A sliver of copper sticking out of a trace towards its neighbour.",
  spurious_copper: "Leftover copper on an area that should be bare board.",
  pin_hole: "A tiny void through the copper, often from plating or etching faults.",
};

// Card colours follow the Positivus services grid: grey, lime, dark, grey, lime, dark.
const VARIANTS = ["", "lime", "dark", "", "lime", "dark"] as const;

const RESULTS = [
  { v: "99.2%", l: "classification accuracy on annotated defect regions" },
  { v: "95.0%", l: "of annotated defects found when a reference image is supplied" },
  { v: "87.9%", l: "of annotated defects found from the uploaded image alone" },
  { v: "~0.5 s", l: "per board on an ordinary CPU, no GPU needed" },
];

const STEPS = [
  {
    t: "Upload a board image",
    d: "Drop in a top-down scan or photo of the bare board. If you have an image of a defect-free board of the same design, add it as a reference for the most precise results. It is optional.",
  },
  {
    t: "Find suspicious regions",
    d: "With a reference, NanoScan aligns the two images and compares them. Without one, it rebuilds what clean copper should look like from the board itself, and a second model throws out false alarms.",
  },
  {
    t: "Name each defect",
    d: "A ResNet-18 network and an XGBoost classifier give every region one of six defect types and a confidence score. A Grad-CAM heatmap shows which pixels drove the decision.",
  },
  {
    t: "Review and repair",
    d: "Step through the defects one by one with a close-up of each, compare against the original image, and get repair advice with a risk level and the tools you will need.",
  },
];

export default function LandingPage() {
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const [open, setOpen] = useState(0);

  return (
    <>
      <header className="topbar landing-head">
        <div className="topbar-inner">
          <Logo />
          <nav className="landing-nav" aria-label="Sections">
            <a href="#defects">Defect types</a>
            <a href="#results">Results</a>
            <a href="#process">How it works</a>
          </nav>
          <div className="topbar-right">
            {status === "loading" ? (
              <span className="auth-placeholder" aria-hidden />
            ) : signedIn ? (
              <>
                <Link href="/sample" className="btn btn-primary">Dashboard</Link>
                <UserMenu />
              </>
            ) : (
              <>
                <Link href="/login" className="btn btn-ghost">Sign in</Link>
                <Link href="/signup" className="btn btn-secondary">Create account</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="container hero">
          <div>
            <h1>Find the defects on your circuit boards in seconds</h1>
            <p className="lead">
              Upload an image of a printed circuit board. NanoScan outlines every defect, names its type and shows
              what the model looked at, so you know exactly what to repair.
            </p>
            <div className="hero-ctas">
              <Link href="/sample" className="btn btn-primary btn-lg">Inspect a board</Link>
              <Link href="/dashboard" className="btn btn-secondary btn-lg">Try sample boards</Link>
            </div>
          </div>

          <div className="hero-visual">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hero-detection.png" alt="A circuit board with five defects outlined in colour" width={640} height={640} />
            <span className="hero-tag">5 of 5 defects found</span>
            <div className="caption">
              <span>Model output on a held-out test board</span>
            </div>
          </div>
        </section>

        <div className="container tech-strip" aria-label="Built with">
          {TECH.map((t) => <span key={t}>{t}</span>)}
        </div>

        <section id="defects" className="container section">
          <div className="section-head">
            <h2><span className="hl">Defect types</span></h2>
            <p>
              NanoScan recognises the six manufacturing defects that matter most on bare boards, and draws each in
              its own colour so you can tell them apart at a glance.
            </p>
          </div>
          <div className="service-grid">
            {DEFECT_CLASSES.map((c, i) => {
              const variant = VARIANTS[i];
              return (
                <article key={c.key} className={`service ${variant}`}>
                  <div className={`service-body ${variant === "dark" ? "on-dark" : ""}`}>
                    <div>
                      <h3><span className="hl">{c.label}</span></h3>
                      <p style={{ marginTop: 18 }}>{DEFECT_TEXT[c.key]}</p>
                    </div>
                    <Link href="/sample" className="arrow-link">
                      <span className="arrow"><Arrow /></span>
                      Check a board
                    </Link>
                  </div>
                  <DefectArt kind={c.key} color={c.color} dark={variant === "dark"}
                             bg={variant === "dark" ? "#191a23" : variant === "lime" ? "#b9ff66" : "#f3f3f3"} />
                </article>
              );
            })}
          </div>

          <div className="cta-block">
            <div>
              <h2>Have a board to check?</h2>
              <p>
                Upload an image and get a defect map, a close-up of every defect and repair advice. No reference
                board needed to get started.
              </p>
              <Link href="/sample" className="btn btn-primary btn-lg">Inspect a board</Link>
            </div>
            <ChipArt />
          </div>
        </section>

        <section id="results" className="container section">
          <div className="section-head">
            <h2><span className="hl">Results</span></h2>
            <p>Measured on the DeepPCB test split: 499 boards and 3,140 defects the model never saw in training.</p>
          </div>
          <div className="results-block">
            {RESULTS.map((r) => (
              <div key={r.v}>
                <div className="v">{r.v}</div>
                <div className="l">{r.l}</div>
              </div>
            ))}
          </div>
          <p className="results-note">
            Trained and tested on black-and-white board scans. Colour photos are accepted but have not been measured,
            and NanoScan tells you when an image looks like one.
          </p>
        </section>

        <section id="process" className="container section">
          <div className="section-head">
            <h2><span className="hl">How it works</span></h2>
            <p>From image to repair plan in four steps.</p>
          </div>
          <div className="process">
            {STEPS.map((s, i) => {
              const isOpen = open === i;
              return (
                <div key={s.t} className={`process-item ${isOpen ? "open" : ""}`}>
                  <button aria-expanded={isOpen} aria-controls={`step-${i}`} onClick={() => setOpen(isOpen ? -1 : i)}>
                    <span className="num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="title">{s.t}</span>
                    <span className="toggle" aria-hidden>{isOpen ? "−" : "+"}</span>
                  </button>
                  {isOpen && <div id={`step-${i}`} className="panel">{s.d}</div>}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <div className="foot-inner on-dark">
          <div className="foot-top">
            <Logo />
            <nav className="foot-links" aria-label="Footer">
              <a href="#defects">Defect types</a>
              <a href="#results">Results</a>
              <a href="#process">How it works</a>
              <Link href="/dashboard">Sample boards</Link>
            </nav>
          </div>
          <div className="foot-mid">
            <div>
              <span className="hl">About NanoScan</span>
              <p style={{ marginTop: 22 }}>
                Automated optical inspection for bare printed circuit boards, trained on the public DeepPCB dataset.
              </p>
            </div>
            <div className="foot-signup">
              <span>{signedIn ? "Ready for the next board?" : "Start inspecting for free"}</span>
              <Link href={signedIn ? "/sample" : "/signup"} className="btn btn-lime btn-lg">
                {signedIn ? "Inspect a board" : "Create account"}
              </Link>
            </div>
          </div>
          <div className="foot-bottom">
            <span>© {new Date().getFullYear()} NanoScan</span>
            <span>Defect images from the DeepPCB dataset</span>
          </div>
        </div>
      </footer>
    </>
  );
}

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7 17 17 7M8 7h9v9" />
    </svg>
  );
}

/** Two copper traces with the given defect drawn on them and a detection box around it. */
function DefectArt({ kind, color, bg, dark }: { kind: string; color: string; bg: string; dark: boolean }) {
  const ink = dark ? "#ffffff" : "#191a23";
  const pad = dark ? "#292a32" : "#ffffff";
  const traceTop = kind === "open"
    ? <><rect x="6" y="30" width="78" height="22" rx="4" fill={ink} /><rect x="104" y="30" width="80" height="22" rx="4" fill={ink} /></>
    : <rect x="6" y="30" width="178" height="22" rx="4" fill={ink} />;

  let defect: React.ReactNode = null;
  let box = { x: 74, y: 22, w: 42, h: 38 };
  switch (kind) {
    case "short":
      defect = <path d="M88 52 L101 52 L99 66 L104 72 L90 72 L92 64 Z" fill={ink} />;
      box = { x: 78, y: 44, w: 36, h: 36 };
      break;
    case "mousebite":
      defect = <><circle cx="80" cy="52" r="6" fill={bg} /><circle cx="95" cy="52" r="7" fill={bg} /><circle cx="110" cy="52" r="5" fill={bg} /></>;
      box = { x: 68, y: 36, w: 54, h: 26 };
      break;
    case "spur":
      defect = <path d="M86 52 L100 52 L95 70 Z" fill={ink} />;
      box = { x: 78, y: 44, w: 32, h: 32 };
      break;
    case "spurious_copper":
      defect = <path d="M88 64 C92 58 104 59 106 64 C109 70 100 74 94 72 C88 71 85 68 88 64 Z" fill={ink} />;
      box = { x: 78, y: 52, w: 38, h: 30 };
      break;
    case "pin_hole":
      defect = <circle cx="95" cy="41" r="5" fill={pad} stroke={ink} strokeWidth="1" />;
      box = { x: 80, y: 26, w: 30, h: 30 };
      break;
  }

  return (
    <svg viewBox="0 0 190 130" role="img" aria-label={`Illustration of a ${kind.replace("_", " ")} defect`}>
      <rect x="1" y="1" width="188" height="128" rx="18" fill={pad} stroke={ink} strokeWidth="1.5" />
      {traceTop}
      <rect x="6" y="84" width="178" height="22" rx="4" fill={ink} />
      <circle cx="30" cy="95" r="8" fill={pad} /><circle cx="160" cy="41" r="8" fill={pad} />
      {defect}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx="3" fill="none" stroke={color} strokeWidth="3" />
    </svg>
  );
}

/** Decorative chip with a lime scan line for the call-to-action block. */
function ChipArt() {
  return (
    <svg viewBox="0 0 260 200" aria-hidden>
      <g stroke="#191a23" strokeWidth="3" strokeLinecap="round">
        {[60, 90, 120, 150].map((y) => <line key={`l${y}`} x1="30" y1={y - 10} x2="62" y2={y - 10} />)}
        {[60, 90, 120, 150].map((y) => <line key={`r${y}`} x1="198" y1={y - 10} x2="230" y2={y - 10} />)}
        {[90, 120, 150, 180].map((x) => <line key={`t${x}`} x1={x - 5} y1="8" x2={x - 5} y2="32" />)}
        {[90, 120, 150, 180].map((x) => <line key={`b${x}`} x1={x - 5} y1="168" x2={x - 5} y2="192" />)}
      </g>
      <rect x="62" y="32" width="136" height="136" rx="18" fill="#191a23" />
      <rect x="86" y="56" width="88" height="88" rx="10" fill="none" stroke="#b9ff66" strokeWidth="3" />
      <rect x="40" y="94" width="180" height="12" rx="6" fill="#b9ff66" stroke="#191a23" strokeWidth="2" />
      <path d="M200 30 l6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6z" fill="#b9ff66" stroke="#191a23" strokeWidth="2" />
    </svg>
  );
}
