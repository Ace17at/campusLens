import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center space-y-4">
      <p className="text-sm font-semibold uppercase tracking-widest text-blue-600">404</p>
      <h1 className="text-4xl font-bold text-slate-900 dark:text-white">Page not found</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        The page you&apos;re looking for doesn&apos;t exist or may have moved.
      </p>
      <div className="pt-2 flex justify-center gap-3">
        <Link
          to="/"
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Go home
        </Link>
        <Link
          to="/browse"
          className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold dark:border-slate-700"
        >
          Browse items
        </Link>
      </div>
    </div>
  );
}
