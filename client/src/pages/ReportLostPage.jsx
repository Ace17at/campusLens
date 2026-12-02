import ReportItemForm from '../components/ReportItemForm';

export default function ReportLostPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-6">
        <span className="inline-block rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          Lost Report
        </span>
        <h1 className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
          Report a Lost Item
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Upload a reference photo (if you have one) and we&apos;ll automatically match against found
          reports on campus.
        </p>
      </div>
      <ReportItemForm type="lost" />
    </div>
  );
}
