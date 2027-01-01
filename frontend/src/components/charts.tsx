import {
  Bar,
  BarChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  ResponsiveContainer,
} from 'recharts';
import { ChartPie } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import type { Point, Ranked, Money } from '@trackmyexpense/shared';
import { money, shortMonth, stamp } from '@/lib/api';
import { EmptyState } from './common';

export function Trend({
  points,
  unit,
  area = false,
}: {
  points: Point[];
  unit?: string;
  area?: boolean;
}) {
  const scale = unit === 'pc' ? 1e6 : unit ? 1e9 : 100;
  const rows = points.map((p) => ({
    ...p,
    value: p.amount == null ? null : Number(p.amount) / scale,
  }));
  const format = (s: string) => (s.length === 7 ? shortMonth(s) : stamp(s));
  const props = { data: rows, margin: { top: 12, right: 8, left: 0, bottom: 0 } };
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="#d1d7ee" strokeDasharray="4 3" />
      <XAxis
        dataKey="label"
        tickFormatter={format}
        tickLine={false}
        axisLine={{ stroke: '#d1d7ee' }}
        tick={{ fontSize: 12, fill: '#46506a' }}
        minTickGap={16}
      />
      <YAxis
        tickLine={false}
        axisLine={false}
        width="auto"
        tick={{ fontSize: 12, fill: '#46506a' }}
        tickFormatter={(v: number) => (unit ? '' : '₹') + v.toLocaleString('en-IN')}
      />
      <Tooltip
        cursor={{ fill: '#6d28f50c' }}
        content={({ active, payload }) => {
          const point = payload?.[0]?.payload as (typeof rows)[number] | undefined;
          return active && point ? (
            <div className="chartTip">
              {format(point.label)}
              <b>{unit ? point.value + ' ' + unit : money(point.amount)}</b>
            </div>
          ) : null;
        }}
      />
    </>
  );
  return (
    <div className="plot">
      <ResponsiveContainer width="100%" height="100%">
        {area ? (
          <AreaChart {...props}>
            {axes}
            <Area
              dataKey="value"
              type="linear"
              stroke="#7026f9"
              fill="#ece5ff"
              strokeWidth={3}
              dot={{ fill: '#fff', r: 4 }}
            />
          </AreaChart>
        ) : (
          <BarChart {...props}>
            {axes}
            <Bar dataKey="value" radius={[5, 5, 0, 0]} fill="#7c36f6" maxBarSize={36} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
export function Donut({ rows, amount }: { rows: Ranked[]; amount: Money }) {
  const [hover, set] = useState<string>(),
    navigate = useNavigate();
  const data = rows.filter((r) => r.orders && Number(r.amount) > 0),
    total = data.reduce((n, r) => n + Number(r.amount), 0);
  if (!data.length || rows.some((r) => r.amount == null))
    return (
      <EmptyState
        icon={ChartPie}
        heading={
          rows.some((r) => r.amount == null) ? 'Incomplete item prices' : 'No category spending'
        }
        tone="mint"
      >
        Shares appear when delivered item prices are available.
      </EmptyState>
    );
  const focus = data.find((r) => r.id === hover);
  return (
    <div className="donut">
      <div className="donutRing">
        <svg viewBox="0 0 100 100" aria-label="Category shares">
          {data.map((r, index) => {
            const size = (Number(r.amount) / total) * 100,
              position =
                (data.slice(0, index).reduce((sum, s) => sum + Number(s.amount), 0) / total) * 100;
            return (
              <circle
                key={r.id}
                pathLength="100"
                cx="50"
                cy="50"
                r="40"
                fill="none"
                transform="rotate(-90 50 50)"
                stroke={r.colour}
                strokeWidth={hover === r.id ? 19 : 16}
                strokeDasharray={Math.max(0.01, size - 0.4) + ' 100'}
                strokeDashoffset={-position}
                onMouseEnter={() => set(r.id)}
                onMouseLeave={() => set(undefined)}
                onClick={() => navigate('/categories/' + r.id)}
              />
            );
          })}
        </svg>
        <div>
          <b>{money(focus ? focus.amount : amount)}</b>
          <small>{focus?.name ?? 'Total'}</small>
        </div>
      </div>
      <div className="legend">
        {data.map((r) => (
          <Link
            key={r.id}
            to={'/categories/' + r.id}
            onMouseEnter={() => set(r.id)}
            onMouseLeave={() => set(undefined)}
          >
            <i style={{ background: r.colour }} />
            {r.name}
            <b>{r.share}%</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
