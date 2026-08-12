export const EMOTIONS = ['Calm', 'Confident', 'FOMO', 'Revenge', 'Tilted', 'Impatient', 'Hesitant', 'Other'] as const;

const TONES: Record<string, string> = {
  calm: 'bg-profit/15 text-profit',
  confident: 'bg-profit/15 text-profit',
  fomo: 'bg-loss/15 text-loss',
  revenge: 'bg-loss/15 text-loss',
  tilted: 'bg-loss/15 text-loss',
};

export default function EmotionBadge({ state }: { state: string | null }) {
  if (!state) return <span className="text-xs text-faint">{'—'}</span>;
  const tone = TONES[state.toLowerCase()] ?? 'bg-white/[0.08] text-dim';
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}>{state}</span>
  );
}
