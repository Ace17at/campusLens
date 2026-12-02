import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { PageSkeleton } from '../components/Skeletons';

export default function MyClaimsPage() {
  const [tab, setTab] = useState('submitted');
  const queryClient = useQueryClient();

  const { data: mineData, isLoading: loadingMine } = useQuery({
    queryKey: ['claims', 'submitted'],
    queryFn: async () => (await api.get('/claims/mine')).data.claims,
  });

  const { data: incomingData, isLoading: loadingIncoming } = useQuery({
    queryKey: ['claims', 'incoming'],
    queryFn: async () => (await api.get('/claims/mine?forMyItems=true')).data.claims,
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status }) =>
      api.patch(`/claims/${id}`, { status, markReturned: status === 'approved' }),
    onSuccess: () => {
      toast.success('Claim updated');
      queryClient.invalidateQueries({ queryKey: ['claims'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const list = tab === 'submitted' ? mineData || [] : incomingData || [];
  const loading = tab === 'submitted' ? loadingMine : loadingIncoming;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Claims &amp; Handover</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Review your submitted ownership claims and incoming claims on items you found.
        </p>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab('submitted')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            tab === 'submitted'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Submitted by Me ({mineData?.length || 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('incoming')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition ${
            tab === 'incoming'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Incoming on My Items ({incomingData?.length || 0})
        </button>
      </div>

      {loading ? (
        <PageSkeleton />
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
          No claims in this view yet.
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((claim) => (
            <div
              key={claim._id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/items/${claim.item?._id}`}
                    className="font-semibold text-slate-900 hover:text-blue-600 dark:text-white"
                  >
                    {claim.item?.title || 'Item'}
                  </Link>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      claim.status === 'likely_valid' || claim.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : claim.status === 'rejected'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    }`}
                  >
                    <ShieldCheck className="h-3 w-3" />
                    {claim.status.replace('_', ' ')} ({Math.round((claim.similarity || 0) * 100)}%)
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Answer: &ldquo;{claim.answer}&rdquo;
                </p>
                <p className="text-xs text-slate-500">
                  Attempt {claim.attempts}/3 · {tab === 'incoming' ? `Claimant: ${claim.claimant?.name}` : `Updated ${new Date(claim.updatedAt).toLocaleDateString()}`}
                </p>
              </div>

              {tab === 'incoming' && !['approved', 'rejected'].includes(claim.status) && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => reviewMutation.mutate({ id: claim._id, status: 'approved' })}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => reviewMutation.mutate({ id: claim._id, status: 'rejected' })}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
