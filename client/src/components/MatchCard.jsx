import { Link } from 'react-router-dom';
import { CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import { resolveImageUrl } from '../lib/api';

export default function MatchCard({ match, currentItemId, canDismiss, onDismiss }) {
  const isLostCurrent = match.lostItem?._id === currentItemId;
  const candidate = isLostCurrent ? match.foundItem : match.lostItem;
  if (!candidate) return null;

  const cover = candidate.images?.[0]?.url ? resolveImageUrl(candidate.images[0].url) : null;
  const totalPct = Math.round((match.scores?.total || 0) * 100);
  const imgPct = Math.round((match.scores?.image || 0) * 100);
  const txtPct = Math.round((match.scores?.text || 0) * 100);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-col sm:flex-row gap-4">
        <Link
          to={`/items/${candidate._id}`}
          className="h-28 w-full sm:w-32 shrink-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800"
        >
          {cover ? (
            <img src={cover} alt={candidate.title} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              No image
            </div>
          )}
        </Link>

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              to={`/items/${candidate._id}`}
              className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
            >
              {candidate.title}
            </Link>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  match.tier === 'strong'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                }`}
              >
                <Sparkles className="h-3 w-3" /> {match.tier.toUpperCase()} · {totalPct}%
              </span>
              {canDismiss && (
                <button
                  type="button"
                  onClick={() => onDismiss(match._id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800"
                  title="Dismiss match"
                >
                  <XCircle className="h-3.5 w-3.5" /> Dismiss
                </button>
              )}
            </div>
          </div>

          <p className="mt-1 text-sm text-slate-600 line-clamp-2 dark:text-slate-400">
            {candidate.description}
          </p>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/70">
              <span className="text-slate-500 dark:text-slate-400">Visual</span>
              <p className="font-semibold text-slate-900 dark:text-white">{imgPct}%</p>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/70">
              <span className="text-slate-500 dark:text-slate-400">Text</span>
              <p className="font-semibold text-slate-900 dark:text-white">{txtPct}%</p>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/70">
              <span className="text-slate-500 dark:text-slate-400">Category</span>
              <p className="font-semibold flex items-center gap-1 text-slate-900 dark:text-white">
                {match.scores?.category === 1 ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Match
                  </>
                ) : (
                  'Diff'
                )}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/70">
              <span className="text-slate-500 dark:text-slate-400">Zone</span>
              <p className="font-semibold text-slate-900 dark:text-white">
                {match.scores?.zone === 1 ? 'Same zone' : candidate.zone}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
