
import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";

export const metadata: Metadata = {
  title: "Medinex",
  description: "Clinical workspace for patients, appointments, and notes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <a href="#workspace" className="skip-link">
          Skip to content
        </a>
        <div className="min-h-screen text-slate-900">

          <Suspense fallback={null}>
            <Header />
          </Suspense>

          <div className="flex flex-col md:flex-row min-h-screen">

            <Suspense fallback={null}>
              <Sidebar />
            </Suspense>

            <main id="workspace" className="flex-1 min-w-0">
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
        </div>
      </body>
    </html>
  );
}
