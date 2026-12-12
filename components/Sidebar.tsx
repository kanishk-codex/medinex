
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
    <aside className="w-full md:w-60 shrink-0 bg-white p-5 border-r border-slate-200">

      <h2 className="text-xs font-bold text-slate-400 tracking-widest mb-6">
        WORKSPACE
      </h2>

      <nav>
        {modules.map((module) => (
          <Link
            key={module.path}
            href={module.path}
            aria-current={pathname === module.path ? "page" : undefined}
            className={`block p-3 mb-2 rounded-lg transition-colors ${
              pathname === module.path
                ? "bg-emerald-100 text-emerald-800 font-semibold"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {module.name}
          </Link>
        ))}
      </nav>

    </aside>
  );
}
