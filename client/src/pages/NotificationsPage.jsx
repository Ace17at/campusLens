import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Bell, CheckCheck } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { PageSkeleton } from '../components/Skeletons';

function formatNotifMessage(n) {
  if (n.type === 'match_found') {
    return `New ${n.payload?.tier || ''} match (${Math.round((n.payload?.score || 0) * 100)}%) between "${n.payload?.lostTitle}" and "${n.payload?.foundTitle}".`;
  }
  if (n.type === 'claim_submitted') {
    return `New verification claim on "${n.payload?.itemTitle}" (${n.payload?.claimStatus?.replace('_', ' ')}).`;
  }
  if (n.type === 'claim_reviewed') {
    return `Your claim on "${n.payload?.itemTitle}" was ${n.payload?.status}.`;
  }
  if (n.type === 'item_moderated') {
    return `Admin marked "${n.payload?.title}" as ${n.payload?.moderationStatus}.`;
  }
  return 'New activity update on CampusLens.';
}

export default function NotificationsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api.get('/notifications')).data,
  });

  const markReadMutation = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (isLoading) return <PageSkeleton />;

  const notifications = data?.notifications || [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time alerts for smart matches and claim updates.
          </p>
        </div>

        {notifications.some((n) => !n.readAt) && (
          <button
            type="button"
            onClick={() => markReadMutation.mutate('read-all')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <CheckCheck className="h-4 w-4" /> Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500 dark:border-slate-700">
          You&apos;re all caught up — no notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n._id}
              className={`flex items-start justify-between gap-4 rounded-2xl border p-4 transition ${
                n.readAt
                  ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  : 'border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/30'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <div>
                  <p className="text-sm text-slate-900 dark:text-slate-100">
                    {formatNotifMessage(n)}
                  </p>
                  <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                    {n.payload?.itemId && (
                      <Link
                        to={`/items/${n.payload.itemId}`}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        View item →
                      </Link>
                    )}
                  </div>
                </div>
              </div>

              {!n.readAt && (
                <button
                  type="button"
                  onClick={() => markReadMutation.mutate(n._id)}
                  className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
