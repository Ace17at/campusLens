import { Link } from 'react-router-dom';
import { Calendar, MapPin, Package } from 'lucide-react';
import { resolveImageUrl } from '../lib/api';
import { STATUS_COLORS } from '../lib/constants';

export default function ItemCard({ item, score }) {
  const cover = item.images?.[0]?.url ? resolveImageUrl(item.images[0].url) : null;

  return (
    <Link
      to={`/items/${item._id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="relative h-48 w-full bg-slate-100 dark:bg-slate-800">
        {cover ? (
          <img
            src={cover}
            alt={item.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-400">
            <Package className="h-12 w-12" />
          </div>
        )}
        <span
          className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
            item.type === 'lost'
              ? 'bg-rose-600 text-white'
              : 'bg-emerald-600 text-white'
          }`}
        >
          {item.type}
        </span>
        {typeof score === 'number' && (
          <span className="absolute right-3 top-3 rounded-full bg-slate-900/85 px-2.5 py-0.5 text-xs font-semibold text-white">
            {Math.round(score * 100)}% relevance
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-slate-900 line-clamp-1 dark:text-white">
            {item.title}
          </h3>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              STATUS_COLORS[item.status] || STATUS_COLORS.open
            }`}
          >
            {item.status}
          </span>
        </div>

        <p className="mt-1 text-sm text-slate-600 line-clamp-2 dark:text-slate-400">
          {item.description}
        </p>

        <div className="mt-auto pt-4 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {item.category}
            </span>
            {(item.colors || []).slice(0, 3).map((color) => (
              <span
                key={color}
                className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-400"
              >
                {color}
              </span>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> {item.zone}
            </span>
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />{' '}
              {new Date(item.eventDate || item.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
