import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { AlertTriangle, CheckCircle2, ImagePlus, Loader2, Sparkles, X } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { CAMPUS_ZONES, CATEGORIES } from '../lib/constants';

const reportSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  category: z.string().min(1, 'Select a category'),
  colorsText: z.string().optional(),
  zone: z.string().min(2, 'Select or enter a campus zone'),
  eventDate: z.string().optional(),
  hiddenDetail: z.string().max(1000).optional(),
});

export default function ReportItemForm({ type }) {
  const navigate = useNavigate();
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(reportSchema),
    defaultValues: {
      title: '',
      description: '',
      category: 'other',
      colorsText: '',
      zone: CAMPUS_ZONES[0],
      eventDate: new Date().toISOString().slice(0, 10),
      hiddenDetail: '',
    },
  });

  const runAiAnalyze = async (file) => {
    setAnalyzing(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const { data } = await api.post('/items/analyze-image', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setAiResult(data);
      if (data.quality?.passed) {
        if (data.category?.label) {
          setValue('category', data.category.label, { shouldValidate: true });
        }
        if (Array.isArray(data.colors) && data.colors.length > 0) {
          setValue('colorsText', data.colors.join(', '), { shouldValidate: true });
        }
        toast.success(
          `AI tagged as ${data.category?.label || 'item'} (${Math.round((data.category?.confidence || 0) * 100)}% confidence)`,
        );
      } else {
        toast.error(data.quality?.reason || 'Image quality check failed');
      }
    } catch (err) {
      setAiResult({ unavailable: true, message: getErrorMessage(err) });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleFileChange = async (e) => {
    const selected = Array.from(e.target.files || []).slice(0, 4);
    if (selected.length === 0) return;

    setFiles(selected);
    const urls = selected.map((f) => URL.createObjectURL(f));
    setPreviews((old) => {
      old.forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });

    await runAiAnalyze(selected[0]);
  };

  const removeImage = (idx) => {
    const nextFiles = files.filter((_, i) => i !== idx);
    const removedUrl = previews[idx];
    if (removedUrl) URL.revokeObjectURL(removedUrl);
    const nextPreviews = previews.filter((_, i) => i !== idx);
    setFiles(nextFiles);
    setPreviews(nextPreviews);
    if (nextFiles.length === 0) {
      setAiResult(null);
    }
  };

  const onSubmit = async (values) => {
    if (aiResult && aiResult.quality && aiResult.quality.passed === false) {
      toast.error('Please replace the blurry or low-resolution image before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('type', type);
      form.append('title', values.title);
      form.append('description', values.description);
      form.append('category', values.category);
      form.append('colors', values.colorsText || '');
      form.append('zone', values.zone);
      if (values.eventDate) form.append('eventDate', values.eventDate);
      if (values.hiddenDetail?.trim()) form.append('hiddenDetail', values.hiddenDetail.trim());
      files.forEach((file) => form.append('images', file));

      const { data } = await api.post('/items', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      toast.success(
        data.matchCount > 0
          ? `Report posted! Found ${data.matchCount} potential match(es).`
          : 'Report posted successfully!',
      );
      navigate(`/items/${data.item._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to submit report'));
    } finally {
      setSubmitting(false);
    }
  };

  const isFound = type === 'found';

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div>
        <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
          Photos (up to 4, max 5 MB each)
        </label>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Upload a clear photo and CampusLens AI will check sharpness, detect dominant colours, and
          pre-fill the category.
        </p>

        <div className="mt-3 flex flex-wrap gap-3">
          <label
            htmlFor="item-images"
            className="flex h-28 w-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-medium text-slate-600 transition hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300"
          >
            <ImagePlus className="mb-1 h-6 w-6" />
            <span>Add photos</span>
            <input
              id="item-images"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          {previews.map((src, idx) => (
            <div
              key={src}
              className="relative h-28 w-28 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700"
            >
              <img src={src} alt={`Upload preview ${idx + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => removeImage(idx)}
                aria-label="Remove photo"
                className="absolute right-1 top-1 rounded-full bg-slate-900/75 p-1 text-white hover:bg-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {analyzing && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-blue-50 px-3.5 py-2.5 text-sm text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            Analyzing photo with CLIP &amp; OpenCV...
          </div>
        )}

        {aiResult && !analyzing && (
          <div
            className={`mt-3 rounded-xl border px-4 py-3 text-sm ${
              aiResult.unavailable
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300'
                : aiResult.quality?.passed
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200'
            }`}
          >
            {aiResult.unavailable ? (
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{aiResult.message}</span>
              </div>
            ) : aiResult.quality?.passed ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Quality passed (sharpness {aiResult.quality.blur_score}) · Predicted{' '}
                    <strong>{aiResult.category?.label}</strong>
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-xs font-semibold">
                  <Sparkles className="h-3 w-3" />
                  {Math.round((aiResult.category?.confidence || 0) * 100)}% confidence
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {aiResult.quality?.reason || 'Image did not pass quality gate'} (sharpness{' '}
                  {aiResult.quality?.blur_score})
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="title" className="block text-sm font-medium">
            Item title
          </label>
          <input
            id="title"
            type="text"
            placeholder={isFound ? 'e.g. Black leather wallet with brass zip' : 'e.g. Black wireless earbuds case'}
            {...register('title')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
          {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title.message}</p>}
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="description" className="block text-sm font-medium">
            Description
          </label>
          <textarea
            id="description"
            rows={3}
            placeholder="Describe distinguishing marks, brand, contents, or exact spot where it was lost/found..."
            {...register('description')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
          {errors.description && (
            <p className="mt-1 text-xs text-rose-600">{errors.description.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="category" className="block text-sm font-medium">
            Category {aiResult?.category?.label ? '(AI pre-filled, editable)' : ''}
          </label>
          <select
            id="category"
            {...register('category')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace('_', ' ')}
              </option>
            ))}
          </select>
          {errors.category && (
            <p className="mt-1 text-xs text-rose-600">{errors.category.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="colorsText" className="block text-sm font-medium">
            Dominant colours (comma-separated)
          </label>
          <input
            id="colorsText"
            type="text"
            placeholder="e.g. black, silver"
            {...register('colorsText')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label htmlFor="zone" className="block text-sm font-medium">
            Campus zone
          </label>
          <select
            id="zone"
            {...register('zone')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          >
            {CAMPUS_ZONES.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          {errors.zone && <p className="mt-1 text-xs text-rose-600">{errors.zone.message}</p>}
        </div>

        <div>
          <label htmlFor="eventDate" className="block text-sm font-medium">
            Date {isFound ? 'found' : 'lost'}
          </label>
          <input
            id="eventDate"
            type="date"
            {...register('eventDate')}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        {isFound && (
          <div className="sm:col-span-2">
            <label htmlFor="hiddenDetail" className="block text-sm font-medium">
              Hidden verification detail (private, server-only)
            </label>
            <input
              id="hiddenDetail"
              type="text"
              placeholder="e.g. Lock screen is a photo of a sunny beach, or red sticker inside lid"
              {...register('hiddenDetail')}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Never shown publicly. Claimants must describe this detail to verify ownership.
            </p>
          </div>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting || analyzing}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {isFound ? 'Publish Found Item' : 'Publish Lost Report'}
      </button>
    </form>
  );
}
