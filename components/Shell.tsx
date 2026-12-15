"use client";

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Header from "./Header";
import Sidebar from "./Sidebar";
import { isAuthScreen, isAccountRole, type WorkspaceAccount } from "../lib/roles";

const SIDEBAR_KEY = "medinex-sidebar";
const SIDEBAR_EVENT = "medinex-sidebar-change";

function subscribeSidebar(onStoreChange: () => void) {
  window.addEventListener(SIDEBAR_EVENT, onStoreChange);
  return () => window.removeEventListener(SIDEBAR_EVENT, onStoreChange);
}

function collapsedSnapshot() {
  return window.localStorage.getItem(SIDEBAR_KEY) === "collapsed";
}

function setCollapsed(next: boolean) {
  window.localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "open");
  window.dispatchEvent(new Event(SIDEBAR_EVENT));
}

function subscribeDesktop(onStoreChange: () => void) {
  const media = window.matchMedia("(min-width: 768px)");
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function desktopSnapshot() {
  return window.matchMedia("(min-width: 768px)").matches;
}

function isAccount(value: unknown): value is WorkspaceAccount {
  if (!value || typeof value !== "object") return false;
  const record = value as WorkspaceAccount;
  return isAccountRole(record.role) && typeof record.home === "string" && Array.isArray(record.memberships);
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const auth = isAuthScreen(pathname);
  const menuRef = useRef<HTMLButtonElement>(null);
  const [account, setAccount] = useState<WorkspaceAccount | null>(null);
  const [accountError, setAccountError] = useState("");
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const collapsed = useSyncExternalStore(subscribeSidebar, collapsedSnapshot, () => false);
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, () => false);
  const mobileOpen = !desktop && menuPath === pathname;

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  useEffect(() => {
    if (auth) return;
    const controller = new AbortController();
    fetch("/api/account", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || !isAccount(body)) {
          throw new Error("Account request failed.");
        }
        if (!controller.signal.aborted) {
          setAccount(body);
          setAccountError("");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setAccount(null);
        setAccountError("The account menu could not be loaded.");
      });
    return () => controller.abort();
  }, [auth]);

  const closeMobile = useCallback((restoreFocus: boolean) => {
    setMenuPath(null);
    if (restoreFocus) menuRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-screen flex-col text-slate-900 md:flex-row">
        {!auth && (
          <Header
            menuOpen={mobileOpen}
            menuRef={menuRef}
            onMenu={() => setMenuPath((current) => current === pathname ? null : pathname)}
          />
        )}
        {!auth && mobileOpen && (
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-30 bg-slate-900/40 md:hidden"
            onClick={() => closeMobile(true)}
          />
        )}
        {!auth && (
          <Sidebar
            account={account}
            accountError={accountError}
            collapsed={collapsed}
            mobileOpen={mobileOpen}
            desktop={desktop}
            onToggleCollapsed={() => setCollapsed(!collapsed)}
            onCloseMobile={closeMobile}
          />
        )}
        <main id="workspace" className="flex min-w-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="p-6 text-slate-500">
                Loading workspace...
              </div>
            }
          >
            {children}
          </Suspense>
        </main>
    </div>
  );
}
