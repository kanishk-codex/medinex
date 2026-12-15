
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isCurrentSection } from "../lib/nav";

const modules = [
  { name: "Dashboard", path: "/" },
  { name: "Patients", path: "/patients" },
  { name: "Appointments", path: "/appointments" },
  { name: "AI Scribe", path: "/scribe" },
  { name: "Medical Records", path: "/records" },
  { name: "Settings", path: "/settings" },
];

export default function Sidebar() {
  const pathname = usePathname();
  if (pathname === "/login") {
  return null;
}

  return (
    <aside className="w-full shrink-0 border-b border-slate-200 bg-white md:w-56 md:border-b-0 md:border-r">
      <p className="hidden px-3 pt-4 text-sm font-medium text-slate-600 md:block">
        Workspace
      </p>

      <nav aria-label="Workspace" className="flex flex-wrap gap-1 p-2 md:flex-col md:flex-nowrap md:p-3">
        {modules.map((module) => {
          const current = isCurrentSection(pathname, module.path);
          return (
            <Link
              key={module.path}
              href={module.path}
              aria-current={current ? "page" : undefined}
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-sm md:w-full ${
                current
                  ? "bg-emerald-100 font-semibold text-emerald-900"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {module.name}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
