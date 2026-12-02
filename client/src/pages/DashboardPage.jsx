import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CheckCircle, PlusCircle, Sparkles, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import ItemCard from '../components/ItemCard';
import { GridSkeleton } from '../components/Skeletons';

export default function DashboardPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['items', 'mine'],
    queryFn: async () => (await api.get('/items?mine=true&limit=50')).data,
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/items/${id}`),
    onSuccess: () => {
      toast.success('Report deleted');
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const closeMutation = useMutation({
    mutationFn: (id) => api.patch(`/items/${id}`, { status: 'returned' }),
    onSuccess: () => {
      toast.success('Item marked as returned');
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const items = data?.items || [];
  const matchedCount = items.filter((i) => i.status === 'matched').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Welcome, {user?.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage your reported items and inspect AI-matched candidates.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            to="/report/lost"
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
          >
            <PlusCircle className="h-4 w-4" /> Report Lost
          </Link>
          <Link
            to="/report/found"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <PlusCircle className="h-4 w-4" /> Report Found
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">My Reports</p>
          <p className="mt-2 text-3xl font-bold">{items.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            With AI Matches
          </p>
          <p className="mt-2 flex items-center gap-2 text-3xl font-bold text-amber-600">
            <Sparkles className="h-6 w-6" /> {matchedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Returned</p>
          <p className="mt-2 text-3xl font-bold text-emerald-600">
            {items.filter((i) => i.status === 'returned').length}
          </p>
        </div>
      </div>

      {isLoading ? (
        <GridSkeleton count={3} />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-700">
          <p className="text-slate-600 dark:text-slate-400">You haven&apos;t reported any items yet.</p>
          <Link
            to="/report/lost"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Create your first report
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item._id} className="flex flex-col gap-2">
              <ItemCard item={item} />
              <div className="flex items-center justify-between px-1 text-xs">
                <Link
                  to={`/items/${item._id}`}
                  className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  View matches &amp; claims →
                </Link>
                <div className="flex items-center gap-2">
                  {item.status !== 'returned' && (
                    <button
                      type="button"
                      onClick={() => closeMutation.mutate(item._id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Mark Returned
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(item._id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
