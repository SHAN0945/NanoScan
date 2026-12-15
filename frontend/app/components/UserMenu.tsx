"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut, useSession } from "next-auth/react";

/** Person silhouette button with an account dropdown: who is signed in, app links and sign out. */
export default function UserMenu() {
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const name = session?.user?.name;
  const email = session?.user?.email;

  return (
    <div className="user-menu" ref={ref}>
      <button className="avatar-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open}
              onClick={() => setOpen((o) => !o)}>
        <Silhouette />
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-who">
            {name && <strong>{name}</strong>}
            {email && <span>{email}</span>}
          </div>
          <Link href="/sample" role="menuitem" onClick={() => setOpen(false)}>Inspect a board</Link>
          <Link href="/dashboard" role="menuitem" onClick={() => setOpen(false)}>Sample boards</Link>
          <button role="menuitem" onClick={() => signOut({ callbackUrl: "/" })}>Sign out</button>
        </div>
      )}
    </div>
  );
}

function Silhouette() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <circle cx="12" cy="8" r="4.2" />
      <path d="M3.5 21c0-4.4 3.8-7.6 8.5-7.6s8.5 3.2 8.5 7.6c0 .5-.4.9-.9.9H4.4c-.5 0-.9-.4-.9-.9z" />
    </svg>
  );
}
