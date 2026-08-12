import { useSettings } from '../contexts/SettingsContext';

export default function ModeToggle() {
  const { mode, setMode } = useSettings();
  return (
    <div className="flex items-center rounded-lg border border-edge/50 bg-canvas/60 p-0.5" role="group" aria-label="Display mode">
      {(['usd', 'pct'] as const).map((m) => (
        <button
          key={m}
          onClick={() => setMode(m)}
          className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
            mode === m ? 'bg-profit/15 text-profit' : 'text-faint hover:text-dim'
          }`}
        >
          {m === 'usd' ? '$' : '%'}
        </button>
      ))}
    </div>
  );
}
