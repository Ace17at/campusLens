import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Camera, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import ItemCard from '../components/ItemCard';
import { GridSkeleton } from '../components/Skeletons';

export default function LandingPage() {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ['items', 'landing'],
    queryFn: async () => (await api.get('/items?limit=6')).data,
  });

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/browse?q=${encodeURIComponent(trimmed)}` : '/browse');
  };

  return (
    <div className="space-y-16 pb-16">
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-br from-blue-50 via-white to-indigo-50 py-16 sm:py-24 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-blue-950/30">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-900/50 dark:text-blue-200">
              <Sparkles className="h-3.5 w-3.5" /> CLIP Visual Search + MiniLM Verification
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
              Lost something on campus? Let AI reunite you in seconds.
            </h1>
            <p className="mt-4 text-lg text-slate-600 dark:text-slate-300">
              Snap a photo to auto-tag category and colours, match lost and found reports visually,
              and verify true ownership securely without public group chaos.
            </p>

            <form onSubmit={handleSearch} className="mt-8 flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder='Try natural language: "black earbuds case near library"'
                  aria-label="Search lost and found items"
                  className="w-full rounded-xl border border-slate-300 bg-white py-3.5 pl-11 pr-4 text-sm shadow-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
              >
                Search AI Index <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/report/lost"
                className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                I Lost Something
              </Link>
              <Link
                to="/report/found"
                className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                I Found Something
              </Link>
            </div>
          </div>

          <div className="mt-14 grid gap-6 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
              <Camera className="h-7 w-7 text-blue-600" />
              <h2 className="mt-3 font-semibold text-slate-900 dark:text-white">
                Under-60s AI Tagging
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                OpenCV checks sharpness while CLIP &amp; KMeans pre-fill item category and dominant
                colours automatically.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
              <Sparkles className="h-7 w-7 text-indigo-600" />
              <h2 className="mt-3 font-semibold text-slate-900 dark:text-white">
                Hybrid Visual + Text Matching
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Combines 512-d image vectors, 384-d semantic descriptions, category, and campus zone
                into transparent match scores.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 backdrop-blur dark:border-slate-800 dark:bg-slate-900/80">
              <ShieldCheck className="h-7 w-7 text-emerald-600" />
              <h2 className="mt-3 font-semibold text-slate-900 dark:text-white">
                Hidden-Detail Verification
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Private details stay server-side. Claimants prove ownership semantically before any
                handover occurs.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Recent Reports</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Latest lost and found items reported across campus
            </p>
          </div>
          <Link
            to="/browse"
            className="text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400"
          >
            View all →
          </Link>
        </div>

        {isLoading ? (
          <GridSkeleton count={6} />
        ) : data?.items?.length ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((item) => (
              <ItemCard key={item._id} item={item} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
            No reports yet. Be the first to post a lost or found item!
          </p>
        )}
      </section>
    </div>
  );
}
