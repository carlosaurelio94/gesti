"use client";
import { useState } from "react";
import { bs, date, monthName, short } from "@/lib/format";
import type { SeriesPoint } from "@/lib/types";

const W = 720, H = 210, L = 52, B = 24, T = 10;
export function SalesChart({ points, unit }: { points: SeriesPoint[]; unit: "day" | "month" }) {
  const [on, setOn] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const label = (p: SeriesPoint, long = false) => (unit === "month" ? monthName(Number(p.bucket.slice(5, 7)), long ? "long" : "short") : long ? date(p.bucket) : String(Number(p.bucket.slice(8, 10))));
  const max = Math.max(...points.map((p) => p.cash + p.credit), 0);
  if (!max) return <p className="muted">Todavía no hay ventas en este período.</p>;
  const mag = 10 ** Math.floor(Math.log10(max));
  const top = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= max)!;
  const step = (W - L) / points.length, bw = Math.min(24, step * 0.7), h = H - B - T;
  const y = (v: number) => T + h - (v / top) * h;
  const every = Math.ceil(points.length / 16);
  const p = on === null ? null : points[on];
  return (
    <div>
      <div className="row between" style={{ marginBottom: 10 }}>
        <div className="legend"><span style={{ "--c": "var(--series-1)" } as React.CSSProperties}>Contado</span><span style={{ "--c": "var(--series-2)" } as React.CSSProperties}>Crédito</span></div>
        <button className="link small" onClick={() => setTable(!table)}>{table ? "Ver gráfico" : "Ver tabla"}</button>
      </div>
      {table ? (
        <table><thead><tr><th>{unit === "month" ? "Mes" : "Fecha"}</th><th className="r">Contado</th><th className="r">Crédito</th></tr></thead>
          <tbody>{points.filter((x) => x.cash + x.credit > 0).map((x) => <tr key={x.bucket}><td>{label(x, true)}</td><td className="r">{bs(x.cash)}</td><td className="r">{bs(x.credit)}</td></tr>)}</tbody></table>
      ) : (
        <div className="chart" onMouseLeave={() => setOn(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Ventas de contado y a crédito por período">
            {[0, 0.5, 1].map((k) => <line key={k} x1={L} x2={W} y1={y(top * k)} y2={y(top * k)} stroke={k ? "var(--rule-soft)" : "var(--ink-2)"} />)}
            {points.map((x, i) => {
              const cx = L + step * i + step / 2, gap = x.cash && x.credit ? 2 : 0;
              return (
                <g key={x.bucket} onMouseEnter={() => setOn(i)}>
                  <rect x={L + step * i} y={T} width={step} height={h} fill={on === i ? "var(--pen-wash)" : "transparent"} />
                  {x.cash > 0 && <rect x={cx - bw / 2} y={y(x.cash)} width={bw} height={y(0) - y(x.cash)} fill="var(--series-1)" />}
                  {x.credit > 0 && <rect x={cx - bw / 2} y={y(x.cash + x.credit)} width={bw} height={Math.max(1, y(0) - y(x.credit) - gap)} fill="var(--series-2)" />}
                </g>
              );
            })}
          </svg>
          {/* Etiquetas en HTML para que no se deformen al estirar el SVG. */}
          {[0.5, 1].map((k) => <span key={k} className="muted" style={{ position: "absolute", left: 0, top: y(top * k) - 9, fontSize: 12 }}>{short(top * k)}</span>)}
          {points.map((x, i) => i % every === 0 && <span key={x.bucket} className="muted" style={{ position: "absolute", left: `${((L + step * (i + 0.5)) / W) * 100}%`, top: H - B + 4, fontSize: 12, transform: "translateX(-50%)" }}>{label(x)}</span>)}
          {p && <div className="tip" style={{ left: `clamp(90px, ${((L + step * (on! + 0.5)) / W) * 100}%, calc(100% - 90px))` }}>{label(p, true)}<br />Contado: {bs(p.cash)}<br />Crédito: {bs(p.credit)}</div>}
        </div>
      )}
    </div>
  );
}

export function Bars({ rows, empty }: { rows: { label: string; value: number; detail?: string }[]; empty: string }) {
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (!max) return <p className="muted">{empty}</p>;
  return <div>{rows.map((r) => <div className="bar-row" key={r.label}><span>{r.label}{r.detail && <span className="muted small"> ({r.detail})</span>}</span><span className="num">{bs(r.value)}</span><div className="bar"><i style={{ width: `${(r.value / max) * 100}%` }} /></div></div>)}</div>;
}
