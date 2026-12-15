"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./Logo";
import UserMenu from "./UserMenu";

const LINKS = [
  { href: "/sample", label: "Inspect a board", short: "Inspect" },
  { href: "/dashboard", label: "Sample boards", short: "Samples" },
];

/** Top bar for signed-in pages: navigation and the account menu. */
export default function AppHeader() {
  const pathname = usePathname();

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Logo />
        <nav className="nav" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname?.startsWith(l.href) ? "page" : undefined}>
              <span className="nav-long">{l.label}</span>
              <span className="nav-short">{l.short}</span>
            </Link>
          ))}
        </nav>
        <div className="topbar-right">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
