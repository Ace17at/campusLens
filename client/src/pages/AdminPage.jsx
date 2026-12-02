import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle, Flag, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { PageSkeleton } from '../components/Skeletons';

export default function AdminPage() {
  const queryClient = useQueryClient();

  const { data: stats, isLoading: loadingStats } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => (await api.get('/admin/stats')).data,
  });

  const { data: queue, isLoading: loadingQueue } = useQuery({
    queryKey: ['admin', 'queue'],
    queryFn: async () => (await api.get('/admin/queue?all=true')).data,
  });

  const moderateMutation = useMutation({
    mutationFn: ({ id, moderationStatus }) =>
      api.patch(`/admin/items/${id}`, { moderationStatus }),
    onSuccess: () => {
      toast.success('Moderation updated');
      queryClient.invalidateQueries({ queryKey: ['admin'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  if (loadingStats || loadingQueue) return <PageSkeleton />;

  const summary = stats?.summary || {};

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Admin Analytics &amp; Queue</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Campus-wide recovery performance, category breakdown, and moderation queue.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase text-slate-500">Total Reports</p>
          <p className="mt-2 text-3xl font-bold">{summary.totalItems || 0}</p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.lostCount || 0} lost · {summary.foundCount || 0} found
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase text-slate-500">Recovery Rate</p>
          <p className="mt-2 text-3xl font-bold text-emerald-600">{summary.recoveryRate || 0}%</p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.returnedCount || 0} returned · {summary.claimedCount || 0} claimed
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase text-slate-500">Active Matches</p>
          <p className="mt-2 text-3xl font-bold text-blue-600">{summary.totalMatches || 0}</p>
          <p className="mt-1 text-xs text-slate-500">{summary.matchedCount || 0} matched items</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase text-slate-500">Pending Claims</p>
          <p className="mt-2 text-3xl font-bold text-amber-600">{summary.pendingClaims || 0}</p>
          <p className="mt-1 text-xs text-slate-500">{summary.totalUsers || 0} registered users</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 font-semibold">Reports by Category</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats?.byCategory || []}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 font-semibold">Reports Over Time</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stats?.timeline || []}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="lost" stroke="#e11d48" strokeWidth={2} />
                <Line type="monotone" dataKey="found" stroke="#059669" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-lg font-bold">Moderation Queue</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                <th className="py-2 pr-4">Item</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Reporter</th>
                <th className="py-2 pr-4">Moderation</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(queue?.items || []).map((item) => (
                <tr key={item._id}>
                  <td className="py-3 pr-4 font-medium">{item.title}</td>
                  <td className="py-3 pr-4 uppercase text-xs">{item.type}</td>
                  <td className="py-3 pr-4 text-slate-500">{item.reporter?.email}</td>
                  <td className="py-3 pr-4">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium dark:bg-slate-800">
                      {item.moderationStatus}
                    </span>
                  </td>
                  <td className="py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() =>
                        moderateMutation.mutate({ id: item._id, moderationStatus: 'approved' })
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        moderateMutation.mutate({ id: item._id, moderationStatus: 'flagged' })
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      <Flag className="h-3.5 w-3.5" /> Flag
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        moderateMutation.mutate({ id: item._id, moderationStatus: 'removed' })
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
