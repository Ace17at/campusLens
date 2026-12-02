import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Calendar, CheckCircle2, Lock, MapPin, Package, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { api, getErrorMessage, resolveImageUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { STATUS_COLORS } from '../lib/constants';
import MatchCard from '../components/MatchCard';
import { PageSkeleton } from '../components/Skeletons';

export default function ItemDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState('');
  const [claimResult, setClaimResult] = useState(null);

  const { data: itemData, isLoading } = useQuery({
    queryKey: ['item', id],
    queryFn: async () => (await api.get(`/items/${id}`)).data.item,
  });

  const { data: matchesData } = useQuery({
    queryKey: ['item', id, 'matches'],
    queryFn: async () => (await api.get(`/items/${id}/matches`)).data.matches,
    enabled: Boolean(itemData),
  });

  const isOwner = Boolean(user && itemData?.reporter?._id === user.id);
  const canReview = Boolean(user && (isOwner || user.role === 'admin'));

  const { data: itemClaimsData } = useQuery({
    queryKey: ['item', id, 'claims'],
    queryFn: async () => (await api.get(`/items/${id}/claims`)).data.claims,
    enabled: canReview,
  });

  const dismissMutation = useMutation({
    mutationFn: (matchId) => api.post(`/matches/${matchId}/dismiss`),
    onSuccess: () => {
      toast.success('Match dismissed');
      queryClient.invalidateQueries({ queryKey: ['item', id, 'matches'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const claimMutation = useMutation({
    mutationFn: (payload) => api.post(`/items/${id}/claims`, payload),
    onSuccess: ({ data }) => {
      setClaimResult(data);
      setAnswer('');
      toast.success(
        data.claim.status === 'likely_valid'
          ? 'Verification looks strong! The reporter has been notified.'
          : 'Claim submitted for manual review.',
      );
      queryClient.invalidateQueries({ queryKey: ['claims'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const reviewClaimMutation = useMutation({
    mutationFn: ({ claimId, status, markReturned }) =>
      api.patch(`/claims/${claimId}`, { status, markReturned }),
    onSuccess: () => {
      toast.success('Claim decision saved');
      queryClient.invalidateQueries({ queryKey: ['item', id] });
      queryClient.invalidateQueries({ queryKey: ['item', id, 'claims'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (isLoading) return <PageSkeleton />;
  if (!itemData) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Item not found</h1>
        <Link to="/browse" className="mt-4 inline-block text-blue-600 hover:underline">
          Back to Browse
        </Link>
      </div>
    );
  }

  const images = itemData.images || [];
  const matches = matchesData || [];
  const canSubmitClaim =
    user && !isOwner && ['open', 'matched'].includes(itemData.status);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="aspect-[4/3] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
            {images[0]?.url ? (
              <img
                src={resolveImageUrl(images[0].url)}
                alt={itemData.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">
                <Package className="h-16 w-16" />
              </div>
            )}
          </div>
          {images.length > 1 && (
            <div className="grid grid-cols-4 gap-2">
              {images.map((img) => (
                <img
                  key={img.publicId}
                  src={resolveImageUrl(img.url)}
                  alt={itemData.title}
                  className="h-20 w-full rounded-xl object-cover border border-slate-200 dark:border-slate-800"
                />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold uppercase ${
                itemData.type === 'lost'
                  ? 'bg-rose-600 text-white'
                  : 'bg-emerald-600 text-white'
              }`}
            >
              {itemData.type}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                STATUS_COLORS[itemData.status] || STATUS_COLORS.open
              }`}
            >
              {itemData.status}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {itemData.category}
            </span>
          </div>

          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">{itemData.title}</h1>
          <p className="text-slate-600 leading-relaxed dark:text-slate-300">
            {itemData.description}
          </p>

          <div className="flex flex-wrap gap-2">
            {(itemData.colors || []).map((color) => (
              <span
                key={color}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-slate-700"
              >
                {color}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <MapPin className="h-4 w-4 text-blue-600" />
              <span>{itemData.zone}</span>
            </div>
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
              <Calendar className="h-4 w-4 text-blue-600" />
              <span>{new Date(itemData.eventDate || itemData.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="col-span-2 text-xs text-slate-500 dark:text-slate-400">
              Reported by <strong className="text-slate-700 dark:text-slate-200">{itemData.reporter?.name}</strong>
            </div>
          </div>

          {canSubmitClaim && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (answer.trim().length < 3) {
                  toast.error('Please enter at least 3 characters');
                  return;
                }
                claimMutation.mutate({ answer: answer.trim() });
              }}
              className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 space-y-3 dark:border-blue-900/50 dark:bg-blue-950/30"
            >
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Lock className="h-4 w-4 text-blue-600" />
                <span>Claim &amp; Verify Ownership</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Describe something that only the owner would know (up to 3 attempts).
              </p>
              <textarea
                rows={2}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="e.g. Lock screen wallpaper, sticker inside case, or exact contents..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={claimMutation.isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                {claimMutation.isPending ? 'Verifying...' : 'Submit Verification Claim'}
              </button>

              {claimResult && (
                <div className="rounded-xl bg-white p-3 text-xs border border-slate-200 dark:border-slate-700 dark:bg-slate-900">
                  <p>
                    Status:{' '}
                    <strong className="uppercase">{claimResult.claim.status.replace('_', ' ')}</strong>{' '}
                    · Similarity: {Math.round((claimResult.claim.similarity || 0) * 100)}% · Attempts
                    remaining: {claimResult.attemptsRemaining}
                  </p>
                </div>
              )}
            </form>
          )}

          {!user && ['open', 'matched'].includes(itemData.status) && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-slate-800 dark:bg-slate-900">
              <Link to="/login" className="font-semibold text-blue-600 hover:underline">
                Sign in
              </Link>{' '}
              to claim this item or verify ownership.
            </div>
          )}
        </div>
      </div>

      {canReview && itemClaimsData && itemClaimsData.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Incoming Verification Claims ({itemClaimsData.length})
          </h2>
          <div className="space-y-3">
            {itemClaimsData.map((c) => (
              <div
                key={c._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.claimant?.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        c.status === 'likely_valid' || c.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                      }`}
                    >
                      {c.status.replace('_', ' ')} · {Math.round((c.similarity || 0) * 100)}% match
                    </span>
                    <span className="text-xs text-slate-500">Attempt {c.attempts}/3</span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">&ldquo;{c.answer}&rdquo;</p>
                </div>
                {!['approved', 'rejected'].includes(c.status) && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        reviewClaimMutation.mutate({
                          claimId: c._id,
                          status: 'approved',
                          markReturned: true,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Handover
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reviewClaimMutation.mutate({ claimId: c._id, status: 'rejected' })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/40"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-blue-600" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            AI-Ranked Candidate Matches ({matches.length})
          </h2>
        </div>

        {matches.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
            No strong or possible matches found yet. We&apos;ll notify you automatically when a matching{' '}
            {itemData.type === 'lost' ? 'found' : 'lost'} report arrives.
          </p>
        ) : (
          <div className="space-y-4">
            {matches.map((m) => (
              <MatchCard
                key={m._id}
                match={m}
                currentItemId={itemData._id}
                canDismiss={canReview}
                onDismiss={(matchId) => dismissMutation.mutate(matchId)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
