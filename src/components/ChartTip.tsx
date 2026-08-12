/* Shared dark tooltip for Recharts. Receives injected props, so keep it loose. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default function ChartTip({ active, payload, label, formatter, labelFormatter }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-edge/60 bg-[#0E1530] px-3 py-2 text-xs shadow-2xl">
      {label != null && label !== '' && (
        <div className="mb-1 text-dim">{labelFormatter ? labelFormatter(label, payload) : label}</div>
      )}
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      {payload.map((p: any, i: number) => (
        <div key={i} className="font-mono font-semibold" style={{ color: p.color || p.payload?.fill || '#E9EEFF' }}>
          {formatter ? formatter(p.value, p) : p.value}
        </div>
      ))}
    </div>
  );
}
