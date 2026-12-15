"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { isCurrentSection } from "../lib/nav";
import {
  initials,
  isAuthScreen,
  navigationFor,
  roleLabel,
  type WorkspaceAccount,
} from "../lib/roles";
import LogoutButton from "./LogoutButton";

function Icon({ name }: { name: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[18px] w-[18px] shrink-0">
      {name === "grid" && (
        <>
          <rect {...common} x="4" y="4" width="6.5" height="6.5" rx="1.2" />
          <rect {...common} x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
          <rect {...common} x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
          <rect {...common} x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
        </>
      )}
      {name === "people" && (
        <>
          <circle {...common} cx="9" cy="8" r="2.2" />
          <circle {...common} cx="16" cy="9" r="1.7" />
          <path {...common} d="M4.5 18.5c.7-2.6 2.5-3.8 4.5-3.8s3.8 1.2 4.5 3.8" />
          <path {...common} d="M13.2 14.8c.6-.3 1.4-.5 2.3-.5 1.5 0 2.8.8 3.4 2.6" />
        </>
      )}
      {name === "calendar" && (
        <>
          <rect {...common} x="4" y="5" width="16" height="14.5" rx="2" />
          <path {...common} d="M4 10h16M8 3.5v3M16 3.5v3" />
        </>
      )}
      {name === "scribe" && (
        <>
          <rect {...common} x="9" y="3.5" width="6" height="10" rx="3" />
          <path {...common} d="M7 11a5 5 0 0 0 10 0M12 16v3.2M9 19.2h6" />
        </>
      )}
      {name === "notes" && (
        <>
          <path {...common} d="M7 3.5h6.5L18 8v11.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5v-14A1.5 1.5 0 0 1 7.5 4z" />
          <path {...common} d="M13.5 3.8V8H18M8.5 12.5h7M8.5 16h5" />
        </>
      )}
      {name === "settings" && (
        <>
          <path {...common} d="M4 8h8M16 8h4M4 16h4M12 16h8" />
          <circle {...common} cx="14" cy="8" r="2" />
          <circle {...common} cx="10" cy="16" r="2" />
        </>
      )}
      {name === "hospital" && (
        <>
          <path {...common} d="M4 20V9l8-4.5L20 9v11" />
          <path {...common} d="M9 20v-5h6v5M12 9v4M10 11h4" />
        </>
      )}
      {name === "care" && (
        <>
          <circle {...common} cx="12" cy="8" r="2.4" />
          <path {...common} d="M6 19.2c.8-3 2.9-4.6 6-4.6s5.2 1.6 6 4.6" />
        </>
      )}
      {name === "platform" && (
        <path {...common} d="M4 7h16M4 12h16M4 17h10" />
      )}
    </svg>
  );
}

export default function Sidebar({
  account,
  accountError,
  collapsed,
  mobileOpen,
  desktop,
  onToggleCollapsed,
  onCloseMobile,
}: {
  account: WorkspaceAccount | null;
  accountError: string;
  collapsed: boolean;
  mobileOpen: boolean;
  desktop: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: (restoreFocus: boolean) => void;
}) {
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const dialog = mobileOpen && !desktop;

  useEffect(() => {
    if (!dialog) return;
    closeRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseMobile(true);
        return;
      }
      if (event.key !== "Tab" || !drawerRef.current) return;
      const items = [...drawerRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea',
      )];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog, onCloseMobile]);

  if (isAuthScreen(pathname)) return null;

  const home = account?.home ?? "/";
  const items = account ? navigationFor(account.role) : [];
  const chip = account
    ? account.status === "pending"
      ? `${roleLabel(account.role)} · Pending`
      : roleLabel(account.role)
    : "";

  return (
    <aside
      id="workspace-sidebar"
      ref={drawerRef}
      role={dialog ? "dialog" : undefined}
      aria-modal={dialog ? true : undefined}
      aria-label={dialog ? "Menu" : "Workspace"}
      className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-[transform,width] duration-200 ease-[cubic-bezier(0.45,0,0.55,1)] md:sticky md:top-0 md:z-auto md:h-screen md:translate-x-0 ${
        collapsed ? "md:w-[4.75rem]" : "md:w-60"
      } ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
    >
      <div className={`flex items-center justify-between gap-2 px-3 py-4 ${collapsed ? "md:justify-center" : ""}`}>
        <Link href={home} className="min-w-0 rounded-md px-1" aria-label="Medinex">
          <span className={`block text-lg font-semibold tracking-tight text-emerald-800 ${collapsed ? "md:hidden" : ""}`}>
            Medinex
          </span>
          <span className={`text-lg font-semibold tracking-tight text-emerald-800 ${collapsed ? "hidden md:block" : "hidden"}`}>
            Mx
          </span>
        </Link>
        <button
          ref={closeRef}
          type="button"
          className="min-h-11 rounded-lg px-3 text-sm text-slate-700 md:hidden"
          onClick={() => onCloseMobile(true)}
        >
          Close
        </button>
      </div>

      <nav aria-label="Workspace" className="flex-1 overflow-y-auto px-2" aria-busy={!account && !accountError}>
        {!account && !accountError && (
          <p className="px-3 py-2 text-sm text-slate-500">Loading menu...</p>
        )}
        {accountError && (
          <p role="alert" className="px-3 py-2 text-sm text-red-700">{accountError}</p>
        )}
        <ul className="space-y-1">
          {items.map((item) => {
            const current = isCurrentSection(pathname, item.path);
            return (
              <li key={item.path}>
                <Link
                  href={item.path}
                  aria-current={current ? "page" : undefined}
                  title={collapsed ? item.name : undefined}
                  onClick={() => onCloseMobile(false)}
                  className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm ${
                    collapsed ? "md:justify-center md:px-0" : ""
                  } ${
                    current
                      ? "bg-emerald-100 font-semibold text-emerald-900"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Icon name={item.icon} />
                  <span className={collapsed ? "md:sr-only" : ""}>{item.name}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-slate-200 p-3">
        {account && (
          <div className={`flex items-center gap-3 ${collapsed ? "md:justify-center" : ""}`}>
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-900"
            >
              {initials(account.full_name || account.email)}
            </span>
            <div className={`min-w-0 ${collapsed ? "md:sr-only" : ""}`}>
              <p className="truncate text-sm font-semibold text-slate-900">{account.full_name}</p>
              <p className="truncate text-xs text-slate-500" title={account.email}>{account.email}</p>
              <p className="mt-1 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                {chip}
              </p>
            </div>
          </div>
        )}
        <LogoutButton compact={collapsed} />
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-pressed={collapsed}
          className="mt-2 hidden min-h-11 w-full rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100 md:inline-flex md:items-center md:justify-center"
        >
          {collapsed ? "Show menu" : "Hide labels"}
        </button>
      </div>
    </aside>
  );
}
