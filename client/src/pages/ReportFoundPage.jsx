import ReportItemForm from '../components/ReportItemForm';

export default function ReportFoundPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          Found Report
        </span>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
          Report a Found Item
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Snap a clear photo for instant AI tagging and add a private hidden detail so only the real
          owner can claim it.
        </p>
      </div>
      <ReportItemForm type="found" />
    </div>
  );
}
