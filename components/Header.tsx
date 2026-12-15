"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "./LogoutButton";

export default function Header() {
  const pathname = usePathname();

  if (pathname === "/login") {
    return null;
  }

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
      <Link href="/" className="min-w-0 rounded-md">
        <p className="text-xl font-semibold tracking-tight text-emerald-800">
          Medinex
        </p>
        <p className="text-sm text-slate-600">
          Clinical workspace
        </p>
      </Link>

      <LogoutButton />
    </header>
  );
}