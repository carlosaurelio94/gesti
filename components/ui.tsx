"use client";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Audit } from "@/lib/types";
import { dateTime, searchable } from "@/lib/format";
import { useApp } from "./app-context";

/** Carga datos y permite recargarlos; descarta respuestas que llegan fuera de orden. */
export function useData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    setError(null);
    load().then((d) => id === seq.current && setData(d), (e) => id === seq.current && setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}

export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { lock.current = false; setBusy(false); }
  };
  return { busy, error, setError, run };
}

export function Modal({ title, copy, width, onClose, children }: { title: string; copy?: string; width?: number; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} style={{ "--copy": copy, "--w": width && `${width}px` } as React.CSSProperties}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}>
      <div className="dlg-head"><h2 id={id}>{title}</h2><button type="button" className="x" aria-label="Cerrar" onClick={onClose}>×</button></div>
      {children}
    </dialog>
  );
}

export function FormModal(p: { title: string; copy?: string; width?: number; submit: string; onClose: () => void; onSubmit: () => Promise<void>; children: ReactNode; aside?: ReactNode }) {
  const { busy, error, run } = useSubmit();
  const send = (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); run(p.onSubmit); };
  return (
    <Modal title={p.title} copy={p.copy} width={p.width} onClose={p.onClose}>
      <form className="dlg-body" onSubmit={send}>
        {p.children}
        {error && <div className="notice bad" role="alert">{error}</div>}
        <div className="dlg-foot">{p.aside}<button type="button" className="btn" onClick={p.onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy ? "Guardando…" : p.submit}</button></div>
      </form>
    </Modal>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Num({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return <input type="number" inputMode="decimal" step="any" min="0" value={value} onChange={(e) => onChange(e.target.value)} onWheel={(e) => e.currentTarget.blur()} {...rest} />;
}

export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export function Sheet({ title, copy, actions, children }: { title?: string; copy?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="sheet" style={{ "--copy": copy } as React.CSSProperties}>
      {(title || actions) && <div className="sheet-head">{title ? <h2>{title}</h2> : <span />}{actions}</div>}
      {children}
    </section>
  );
}

type Stat = [label: ReactNode, value: string, tone?: "bad"];
/** Resumen de color al inicio de un módulo: una cifra principal y las que la explican. */
export function Hero({ copy, label, unit = "Bs", value, stats, children }: { copy?: string; label: string; unit?: string | null; value: string; stats: Stat[]; children?: ReactNode }) {
  return (
    <section className="hero" aria-label={label} style={{ "--copy": copy } as React.CSSProperties}>
      <div><span>{label}</span><div className="big">{unit && <small>{unit} </small>}{value}</div></div>
      <div className="hero-side">{stats.map(([l, v, tone], i) => <div key={i}>{l}<b className={tone}>{v}</b></div>)}</div>
      {children}
    </section>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
export const Avatar = ({ name, copy }: { name: string; copy?: string }) => <span className="avatar" aria-hidden="true" style={{ "--copy": copy } as React.CSSProperties}>{initials(name)}</span>;

/** Verdadero cuando hay ancho para mostrar listado y detalle juntos. Solo se usa dentro del shell, ya en el navegador. */
export function useWide(min = 1161) {
  const query = `(min-width: ${min}px)`;
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query), on = () => setWide(m.matches);
    on(); m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return wide;
}

export function Head({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <header className="head"><div><h1>{title}</h1>{text && <p>{text}</p>}</div><div className="row">{children}</div></header>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{children}</div>;
}

export function Status({ error, loading, onRetry }: { error: string | null; loading: boolean; onRetry: () => void }) {
  if (error) return <div className="notice bad" role="alert">{error} <button className="link" onClick={onRetry}>Reintentar</button></div>;
  return loading ? <div className="empty" role="status">Cargando…</div> : null;
}

/** Muestra quién creó y quién modificó por última vez el registro. */
export function AuditLine({ of }: { of: Audit }) {
  const { memberName } = useApp();
  return (
    <p className="audit">
      Alta: {dateTime(of.created_at)} por {memberName(of.created_by)}.
      {of.updated_at !== of.created_at && <> Última modificación: {dateTime(of.updated_at)} por {memberName(of.updated_by)}.</>}
    </p>
  );
}

export type Option = { id: string; label: string; detail?: string; search?: string };
export function Picker({ options, value, onPick, placeholder, label }: { options: Option[]; value?: string; onPick: (id: string) => void; placeholder: string; label: string }) {
  const chosen = options.find((o) => o.id === value)?.label ?? "";
  const [text, setText] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const listId = useId();
  const words = searchable(text ?? "").split(" ").filter(Boolean);
  const found = text === null ? [] : options.filter((o) => { const h = searchable(`${o.label} ${o.search ?? ""}`); return words.every((w) => h.includes(w)); }).slice(0, 40);
  const pick = (o: Option) => { onPick(o.id); setText(null); setAt(0); };
  return (
    <div className="picker">
      <input role="combobox" aria-label={label} aria-expanded={found.length > 0} aria-controls={listId} autoComplete="off" placeholder={placeholder}
        value={text ?? chosen} onFocus={() => setText("")} onClick={() => text === null && setText("")} onBlur={() => setText(null)}
        onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (text === null) setText(""); else setAt((i) => Math.min(i + 1, found.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); if (words.length && found[at]) pick(found[at]); }
          else if (e.key === "Escape" && text !== null) { e.preventDefault(); e.stopPropagation(); setText(null); }
        }} />
      {text !== null && (
        <ul role="listbox" id={listId} hidden={!found.length && !words.length}>
          {found.map((o, i) => <li key={o.id} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(o); }}><span>{o.label}</span><span className="muted small">{o.detail}</span></li>)}
          {!found.length && <li className="muted">Sin resultados</li>}
        </ul>
      )}
    </div>
  );
}

/** Muestra de a 100 filas para que listados largos sigan siendo ágiles. */
export function useMore<T>(rows: T[]) {
  const [n, setN] = useState(100);
  return { shown: rows.slice(0, n), more: rows.length > n ? <div style={{ padding: 16 }}><button className="btn sm" onClick={() => setN(n + 200)}>Mostrar más ({rows.length - n})</button></div> : null };
}
