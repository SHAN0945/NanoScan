"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import Logo from "./Logo";

const LINKS = [
  { href: "/sample", label: "Inspect a board", short: "Inspect" },
  { href: "/dashboard", label: "Sample boards", short: "Samples" },
];

/** Top bar for signed-in pages: navigation, current user and sign out. */
export default function AppHeader() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const name = session?.user?.name || session?.user?.email || "";

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Logo href="/sample" />
        <nav className="nav" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname?.startsWith(l.href) ? "page" : undefined}>
              <span className="nav-long">{l.label}</span>
              <span className="nav-short">{l.short}</span>
            </Link>
          ))}
        </nav>
        <div className="topbar-right">
          {name && (
            <div className="user-chip" title={session?.user?.email ?? undefined}>
              <span className="avatar" aria-hidden>{name[0]?.toUpperCase()}</span>
              <span className="name">{name}</span>
            </div>
          )}
          <button className="btn btn-ghost btn-sm" onClick={() => signOut({ callbackUrl: "/login" })}>
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
