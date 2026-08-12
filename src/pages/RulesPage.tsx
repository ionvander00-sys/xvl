import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Pencil, Trash2, Check, X, ScrollText, ClipboardList } from 'lucide-react';
import { api, fetchRules, createRule, updateRule, deleteRule } from '../lib/api';
import type { Rule, WeeklyReview } from '../lib/types';
import { weekRangeLabel } from '../lib/dates';
import ConfirmDialog from '../components/ConfirmDialog';
import { Card, EmptyState, ErrorBanner, SkeletonBlock, Spinner } from '../components/ui';

function ReviewsHistory() {
  const [reviews, setReviews] = useState<WeeklyReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    api<{ reviews: WeeklyReview[] }>('/reviews')
      .then((d) => setReviews(d.reviews))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load reviews.'));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>;
  if (reviews === null) {
    return (
      <div className="mt-4 space-y-2">
        {[...Array(3)].map((_, i) => <SkeletonBlock key={i} className="h-20" />)}
      </div>
    );
  }
  if (reviews.length === 0) {
    return (
      <div className="mt-4">
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="No weekly reviews yet"
          message="At the start of each week, XVL prompts you on the Calendar page to reflect on the prior week. Your saved takeaways will collect here."
        />
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-3">
      {reviews.map((r) => (
        <Card key={r.id} className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-bold text-ink">Week of {weekRangeLabel(r.week_start_date)}</p>
            <p className="text-[11px] text-faint">
              saved {new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-dim">{r.takeaway_text}</p>
        </Card>
      ))}
    </div>
  );
}

export default function RulesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'reviews' ? 'reviews' : 'rules';

  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newText, setNewText] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Rule | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRules(await fetchRules());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load rules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newText.trim();
    if (!text) { setError('Rule text is required.'); return; }
    setAdding(true);
    setError(null);
    try {
      await createRule(text);
      setNewText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add rule.');
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (r: Rule) => {
    setEditingId(r.id);
    setEditText(r.text);
  };

  const saveEdit = async () => {
    if (editingId === null) return;
    const text = editText.trim();
    if (!text) { setError('Rule text cannot be empty.'); return; }
    setSavingEdit(true);
    setError(null);
    try {
      await updateRule(editingId, { text });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule.');
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleActive = async (r: Rule) => {
    setTogglingId(r.id);
    setError(null);
    try {
      await updateRule(r.id, { is_active: !r.is_active });
      setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, is_active: !r.is_active } : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule.');
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await deleteRule(deleting.id);
      setDeleting(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeCount = rules.filter((r) => r.is_active).length;
  const inputCls = 'w-full rounded border border-edge/50 bg-canvas/70 px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">{tab === 'rules' ? 'Trading rules' : 'Weekly reviews'}</h1>
          <p className="text-xs text-dim">
            {tab === 'rules'
              ? `${loading ? '…' : `${activeCount} active · ${rules.length} total`} — active rules appear as a checklist when you log a trade.`
              : 'Your saved end-of-week takeaways, newest first.'}
          </p>
        </div>
        <div className="ml-auto flex rounded border border-edge/50 bg-canvas/60 p-0.5">
          {([['rules', 'Rules', ScrollText], ['reviews', 'Reviews', ClipboardList]] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setSearchParams(id === 'rules' ? {} : { tab: id })}
              className={`flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-semibold transition-colors ${
                tab === id ? 'nav-glow bg-profit/15 text-profit' : 'text-faint hover:text-dim'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'reviews' ? (
        <ReviewsHistory />
      ) : (
        <>
          {/* Add rule */}
          <Card className="mt-4 p-3">
            <form onSubmit={addRule} className="flex gap-2">
              <input
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder='e.g. "Max 1% risk per trade" or "No trading after 2 losses in a day"'
                className={inputCls}
                maxLength={300}
              />
              <button
                type="submit"
                disabled={adding || !newText.trim()}
                className="flex shrink-0 items-center gap-1.5 rounded bg-profit px-3.5 py-2 text-sm font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-50"
              >
                {adding ? <Spinner className="h-3.5 w-3.5 text-[var(--btn-ink)]" /> : <Plus className="h-4 w-4" />}
                Add rule
              </button>
            </form>
          </Card>

          {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

          {/* Rules list */}
          {loading ? (
            <div className="mt-4 space-y-2">
              {[...Array(4)].map((_, i) => <SkeletonBlock key={i} className="h-14" />)}
            </div>
          ) : rules.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<ScrollText className="h-5 w-5" />}
                title="No rules yet"
                message='Write down the rules you actually trade by — e.g. "Only trade London/NY session". They will show up as a checklist on every trade you log, and XVL will track how you perform when you follow them vs when you don’t.'
              />
            </div>
          ) : (
            <Card className="mt-4 divide-y divide-edge/20">
              {rules.map((r) => (
                <div key={r.id} className={`flex items-center gap-3 px-4 py-3 ${r.is_active ? '' : 'opacity-55'}`}>
                  <button
                    onClick={() => toggleActive(r)}
                    disabled={togglingId === r.id}
                    role="switch"
                    aria-checked={r.is_active}
                    title={r.is_active ? 'Active — shown when logging trades' : 'Inactive — hidden from the trade checklist'}
                    className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
                      r.is_active ? 'border-profit/60 bg-profit/30' : 'border-edge/60 bg-canvas/70'
                    } ${togglingId === r.id ? 'opacity-50' : ''}`}
                  >
                    <span
                      className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full transition-all ${
                        r.is_active ? 'left-[18px] bg-profit' : 'left-[3px] bg-faint'
                      }`}
                    />
                  </button>

                  {editingId === r.id ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') setEditingId(null); }}
                        className="w-full rounded border border-profit/40 bg-canvas/70 px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-profit/30"
                        maxLength={300}
                        autoFocus
                      />
                      <button onClick={saveEdit} disabled={savingEdit} aria-label="Save rule" className="rounded p-1.5 text-profit hover:bg-profit/10 disabled:opacity-50">
                        {savingEdit ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
                      </button>
                      <button onClick={() => setEditingId(null)} aria-label="Cancel edit" className="rounded p-1.5 text-dim hover:bg-white/[0.05] hover:text-ink">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="min-w-0 flex-1 text-sm leading-snug text-ink">{r.text}</p>
                      {!r.is_active && (
                        <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-faint">Inactive</span>
                      )}
                      <button onClick={() => startEdit(r)} aria-label="Edit rule" className="shrink-0 rounded p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setDeleting(r)} aria-label="Delete rule" className="shrink-0 rounded p-1.5 text-faint hover:bg-loss/10 hover:text-loss">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Delete this rule?"
        message={deleting ? `“${deleting.text}” will be removed from your rulebook. Past trades keep their recorded compliance.` : ''}
        loading={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </motion.div>
  );
}
