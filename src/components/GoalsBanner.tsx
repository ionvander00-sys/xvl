import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Target, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import type { Goal } from '../lib/types';
import { Card } from './ui';

/** Compact reminder card on the Calendar dashboard: the user's top 2 goals. */
export default function GoalsBanner() {
  const [goals, setGoals] = useState<Goal[] | null>(null);

  useEffect(() => {
    api<{ goals: Goal[] }>('/goals?limit=2')
      .then((d) => setGoals((d.goals ?? []).slice(0, 2)))
      .catch(() => setGoals([]));
  }, []);

  if (!goals || goals.length === 0) return null;

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-faint">
          <Target className="h-3.5 w-3.5 text-profit" /> Your goals
        </p>
        <Link to="/app/goals" className="flex items-center gap-1 text-[11px] font-medium text-faint transition-colors hover:text-profit">
          All goals <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      <ul className="mt-2.5 space-y-2">
        {goals.map((g) => (
          <li key={g.id} className="flex items-start gap-2 text-sm leading-snug text-ink">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-profit" style={{ boxShadow: '0 0 6px rgba(var(--glow-rgb), 0.6)' }} />
            {g.text}
          </li>
        ))}
      </ul>
    </Card>
  );
}
