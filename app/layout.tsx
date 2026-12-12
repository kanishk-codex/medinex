
import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import Header from "../components/Header";
import Sidebar from "../components/Sidebar";

export const metadata: Metadata = {
  title: "Medinex | Intelligent Healthcare",
  description: "Intelligent healthcare management platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <div className="min-h-screen bg-slate-100 text-slate-900">

          <Suspense fallback={null}>
            <Header />
          </Suspense>

          <div className="flex flex-col md:flex-row min-h-screen">

            <Suspense fallback={null}>
              <Sidebar />
            </Suspense>

            <main className="flex-1 min-w-0">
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
