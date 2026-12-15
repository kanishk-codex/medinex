import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import Shell from "../components/Shell";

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
        <Suspense
          fallback={
            <div className="p-6 text-slate-500">
              Loading workspace...
            </div>
          }
        >
          <Shell>{children}</Shell>
        </Suspense>
      </body>
    </html>
  );
}
