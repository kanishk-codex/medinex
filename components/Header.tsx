"use client";

import { usePathname } from "next/navigation";
import LogoutButton from "./LogoutButton";

export default function Header() {
  const pathname = usePathname();

  if (pathname === "/login") {
    return null;
  }

  return (
    <header className="bg-white border-b border-slate-200 px-6 py-5 flex items-center justify-between">

      <div>
        <h1 className="text-3xl font-bold text-emerald-700">
          MEDINEX
        </h1>

        <p className="text-sm text-slate-500 mt-1">
          Intelligent Healthcare Platform
        </p>
      </div>

      <LogoutButton />

    </header>
  );
}