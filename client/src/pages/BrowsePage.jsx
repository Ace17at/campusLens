import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { CAMPUS_ZONES, CATEGORIES } from '../lib/constants';
import ItemCard from '../components/ItemCard';
import { GridSkeleton } from '../components/Skeletons';

export default function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQ = searchParams.get('q') || '';
  const [inputQ, setInputQ] = useState(initialQ);

  const q = searchParams.get('q') || '';
  const type = searchParams.get('type') || '';
  const category = searchParams.get('category') || '';
  const zone = searchParams.get('zone') || '';
  const page = Number(searchParams.get('page') || 1);

  const updateFilter = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setSearchParams(next);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    updateFilter('q', inputQ.trim());
  };

  const { data, isLoading } = useQuery({
    queryKey: ['browse', { q, type, category, zone, page }],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (type) params.set('type', type);
      if (category) params.set('category', category);
      if (zone) params.set('zone', zone);
      params.set('page', String(page));
      params.set('limit', '12');

      if (q) {
        params.set('q', q);
        const res = await api.get(`/search?${params.toString()}`);
        return {
          isSearch: true,
          mode: res.data.mode,
          entries: res.data.items,
          pagination: res.data.pagination,
        };
      }

      const res = await api.get(`/items?${params.toString()}`);
      return {
        isSearch: false,
        entries: res.data.items.map((item) => ({ item })),
        pagination: res.data.pagination,
      };
    },
  });

  const entries = data?.entries || [];
  const pagination = data?.pagination || { page: 1, pages: 1, total: 0 };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white">
            Browse &amp; AI Search
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Search naturally by appearance, colour, or campus zone using CLIP + MiniLM embeddings.
          </p>
        </div>

        {data?.isSearch && (
          <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200">
            <Sparkles className="h-3.5 w-3.5" />
            {data.mode === 'semantic_hybrid'
              ? 'CLIP + MiniLM Semantic Search'
              : 'Keyword Fallback Search'}
          </span>
        )}
      </div>

      <form
        onSubmit={handleSearchSubmit}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={inputQ}
            onChange={(e) => setInputQ(e.target.value)}
            placeholder='e.g. "black wallet near library"'
            aria-label="Natural language search"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <select
          aria-label="Filter by report type"
          value={type}
          onChange={(e) => updateFilter('type', e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All types</option>
          <option value="lost">Lost only</option>
          <option value="found">Found only</option>
        </select>

        <select
          aria-label="Filter by category"
          value={category}
          onChange={(e) => updateFilter('category', e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace('_', ' ')}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by campus zone"
          value={zone}
          onChange={(e) => updateFilter('zone', e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All zones</option>
          {CAMPUS_ZONES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Search
        </button>
      </form>

      {isLoading ? (
        <GridSkeleton count={6} />
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500 dark:border-slate-700">
          No matching items found. Try clearing filters or broadening your description.
        </div>
      ) : (
        <>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map(({ item, score }) => (
              <ItemCard key={item._id} item={item} score={score} />
            ))}
          </div>

          {pagination.pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateFilter('page', String(page - 1))}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600 dark:text-slate-400">
                Page {pagination.page} of {pagination.pages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.pages}
                onClick={() => updateFilter('page', String(page + 1))}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
