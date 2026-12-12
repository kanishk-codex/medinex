import Link from "next/link";

export default function Settings() {
  return (
    <main className="min-h-screen bg-slate-100 p-8 text-slate-900">
      <Link href="/" className="text-emerald-700">
        ← Back to Dashboard
      </Link>

      <h1 className="text-3xl font-bold mt-6">
        Settings
      </h1>

      <div className="bg-white rounded-xl p-6 mt-8 shadow-sm">
        <h2 className="text-xl font-semibold">
          Account Settings
        </h2>

        <p className="mt-4 text-slate-500">
          Authentication integration pending.
        </p>
      </div>

      <div className="bg-white rounded-xl p-6 mt-6 shadow-sm">
        <h2 className="text-xl font-semibold">
          Organization Settings
        </h2>

        <p className="mt-4 text-slate-500">
          Hospital and staff management pending.
        </p>
      </div>
    </main>
  );
}