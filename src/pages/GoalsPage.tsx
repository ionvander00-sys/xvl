import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Pencil, Trash2, Check, X, Target } from 'lucide-react';
import { api } from '../lib/api';
import type { Goal } from '../lib/types';
import ConfirmDialog from '../components/ConfirmDialog';
import { Card, EmptyState, ErrorBanner, SkeletonBlock, Spinner } from '../components/ui';

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newText, setNewText] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ goals: Goal[] }>('/goals');
      setGoals(data.goals ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load goals.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const addGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newText.trim();
    if (!text) { setError('Goal text is required.'); return; }
    setAdding(true);
    setError(null);
    try {
      await api('/goals', { method: 'POST', body: JSON.stringify({ text }) });
      setNewText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add goal.');
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (g: Goal) => {
    setEditingId(g.id);
    setEditText(g.text);
  };

  const saveEdit = async () => {
    if (editingId === null) return;
    const text = editText.trim();
    if (!text) { setError('Goal text cannot be empty.'); return; }
    setSavingEdit(true);
    setError(null);
    try {
      await api('/goals', { method: 'PUT', body: JSON.stringify({ id: editingId, text }) });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update goal.');
    } finally {
      setSavingEdit(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await api('/goals', { method: 'DELETE', body: JSON.stringify({ id: deleting.id }) });
      setDeleting(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete goal.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const inputCls = 'w-full rounded border border-edge/50 bg-canvas/70 px-3.5 py-2.5 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30';

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mx-auto max-w-3xl">
      <div>
        <h1 className="grad-text font-display text-xl font-bold sm:text-2xl">Goals</h1>
        <p className="text-xs text-dim">
          Your personal trading goals and reminders — the top two show on your Calendar dashboard.
        </p>
      </div>

      {/* Add goal */}
      <Card className="mt-4 p-3">
        <form onSubmit={addGoal} className="flex gap-2">
          <input
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder='e.g. "Stay disciplined" or "Hit $10K this quarter"'
            className={inputCls}
            maxLength={300}
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded bg-profit px-3.5 py-2 text-sm font-bold text-[var(--btn-ink)] hover:brightness-110 disabled:opacity-50"
          >
            {adding ? <Spinner className="h-3.5 w-3.5 text-[var(--btn-ink)]" /> : <Plus className="h-4 w-4" />}
            Add goal
          </button>
        </form>
      </Card>

      {error && <div className="mt-4"><ErrorBanner message={error} onRetry={load} /></div>}

      {/* Goals list */}
      {loading ? (
        <div className="mt-4 space-y-2">
          {[...Array(3)].map((_, i) => <SkeletonBlock key={i} className="h-14" />)}
        </div>
      ) : goals.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<Target className="h-5 w-5" />}
            title="No goals yet"
            message="Write down what you’re working toward — ‘Stop revenge trading’, ‘Pass the eval by March’, ‘Risk max 1% per trade’. They’ll greet you on your dashboard every session."
          />
        </div>
      ) : (
        <Card className="mt-4 divide-y divide-edge/20">
          {goals.map((g) => (
            <div key={g.id} className="flex items-center gap-3 px-4 py-3">
              <Target className="h-4 w-4 shrink-0 text-profit" />
              {editingId === g.id ? (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <input
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') setEditingId(null); }}
                    className="w-full rounded border border-profit/40 bg-canvas/70 px-3 py-1.5 text-sm text-ink focus:outline-none focus:ring-1 focus:ring-profit/30"
                    maxLength={300}
                    autoFocus
                  />
                  <button onClick={saveEdit} disabled={savingEdit} aria-label="Save goal" className="rounded p-1.5 text-profit hover:bg-profit/10 disabled:opacity-50">
                    {savingEdit ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
                  </button>
                  <button onClick={() => setEditingId(null)} aria-label="Cancel edit" className="rounded p-1.5 text-dim hover:bg-white/[0.05] hover:text-ink">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug text-ink">{g.text}</p>
                    <p className="mt-0.5 text-[10px] text-faint">
                      added {new Date(g.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </p>
                  </div>
                  <button onClick={() => startEdit(g)} aria-label="Edit goal" className="shrink-0 rounded p-1.5 text-faint hover:bg-white/[0.05] hover:text-ink">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleting(g)} aria-label="Delete goal" className="shrink-0 rounded p-1.5 text-faint hover:bg-loss/10 hover:text-loss">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          ))}
        </Card>
      )}

      <ConfirmDialog
        open={!!deleting}
        title="Delete this goal?"
        message={deleting ? `“${deleting.text}” will be removed from your goals.` : ''}
        loading={deleteBusy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </motion.div>
  );
}
