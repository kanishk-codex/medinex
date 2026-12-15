"use client";

import { usePathname } from "next/navigation";
import type { RefObject } from "react";
import { isAuthScreen } from "../lib/roles";

export default function Header({
  menuOpen,
  onMenu,
  menuRef,
}: {
  menuOpen: boolean;
  onMenu: () => void;
  menuRef: RefObject<HTMLButtonElement | null>;
}) {
  const pathname = usePathname();
  if (isAuthScreen(pathname)) return null;

  return (
    <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
      <button
        ref={menuRef}
        type="button"
        aria-expanded={menuOpen}
        aria-controls="workspace-sidebar"
        onClick={onMenu}
        className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-800"
      >
        {menuOpen ? "Close" : "Menu"}
      </button>
      <p className="text-lg font-semibold tracking-tight text-emerald-800">
        Medinex
      </p>
    </header>
  );
}
