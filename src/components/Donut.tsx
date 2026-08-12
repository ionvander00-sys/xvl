import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';

export interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

export default function Donut({ slices, centerTop, centerBottom }: {
  slices: DonutSlice[];
  centerTop: string;
  centerBottom: string;
}) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const data = total > 0 ? slices.filter((s) => s.value > 0) : [{ name: 'No data', value: 1, color: '#232C55' }];

  return (
    <div className="relative h-[170px]">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            innerRadius={56}
            outerRadius={76}
            startAngle={90}
            endAngle={-270}
            paddingAngle={data.length > 1 ? 2 : 0}
            cornerRadius={4}
            strokeWidth={0}
            isAnimationActive
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-xl font-bold text-ink">{centerTop}</span>
        <span className="text-[10px] uppercase tracking-wider text-faint">{centerBottom}</span>
      </div>
    </div>
  );
}
