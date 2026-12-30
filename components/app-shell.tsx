"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { addDays, num, today as getToday } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Business, Currency, Member } from "@/lib/types";
import { AppContext } from "./app-context";
import { Icon, Logo, type IconName } from "./icons";
import { RatesModal } from "./rates";
import { ThemeSwitch } from "./theme";
import { Field, useSubmit } from "./ui";

const NAV: [string, string, string, IconName][] = [
  ["/", "Panel", "var(--slate)", "home"], ["/ventas", "Ventas", "var(--blue)", "sales"], ["/compras", "Compras", "var(--yellow)", "cart"],
  ["/inventario", "Inventario", "var(--sky)", "box"], ["/cobrar", "Por cobrar", "var(--pink)", "card"], ["/iva", "IVA", "var(--mint)", "percent"],
  ["/contactos", "Contactos", "var(--slate)", "people"], ["/importar", "Importar", "var(--slate)", "import"], ["/ajustes", "Ajustes", "var(--slate)", "settings"],
];
const isAt = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

type Loaded = { userId: string; business: Business; members: Member[]; currencies: Currency[] };

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [state, setState] = useState<Loaded | "loading" | "new">("loading");
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState({ "/cobrar": 0, "/compras": 0 } as Record<string, number>);
  const [today, setToday] = useState("");
  const [menu, setMenu] = useState(false);
  const [rates, setRates] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((t: string) => { setMsg(t); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(null), 4000); }, []);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return router.replace("/login");
      let list = await api.businesses();
      if (!list.length && (await api.acceptInvitations()) > 0) list = await api.businesses();
      const business = list[0];
      if (!business) return setState("new");
      const now = getToday();
      const [members, currencies, owed, due] = await Promise.all([
        api.members(business.id), api.currencies(business.id), api.dueReminders(business.id, now), api.payables(business.id, addDays(now, business.payable_alert_days)),
      ]);
      setToday(now); setCounts({ "/cobrar": owed.length, "/compras": due.length }); setError(null);
      setState({ userId: data.session.user.id, business, members, currencies });
    } catch (e) { setError((e as Error).message); }
  }, [router]);

  useEffect(() => {
    load();
    const { data } = supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") router.replace("/login"); });
    // Al volver a la pestaña se actualizan los avisos (y la fecha, si cambió el día).
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onShow); };
  }, [load, router]);
  useEffect(() => setMenu(false), [path]);

  if (error && typeof state === "string") return <div className="auth"><div className="notice bad" role="alert">{error} <button className="link" onClick={load}>Reintentar</button></div></div>;
  if (state === "loading") return <div className="auth" role="status">Abriendo Gesti…</div>;
  if (state === "new") return <NewBusiness onDone={load} />;

  const { business, members, currencies, userId } = state;
  const memberName = (id: string | null) => {
    if (!id) return "el sistema";
    const m = members.find((x) => x.user_id === id);
    return m ? m.full_name || m.email : "un usuario que ya no está";
  };
  return (
    <AppContext.Provider value={{ userId, business, members, currencies, today, memberName, refresh: load, toast, isOwner: members.some((m) => m.user_id === userId && m.role === "owner") }}>
      <div className="shell">
        <aside className={`side ${menu ? "open" : ""}`}>
          <Brand detail={business.name} />
          <nav className="nav" aria-label="Módulos">
            {NAV.map(([href, label, tab, icon]) => (
              <Link key={href} href={href} aria-current={isAt(path, href) ? "page" : undefined} onClick={() => setMenu(false)} style={{ "--tab": tab } as React.CSSProperties}>
                <span className="tile"><Icon name={icon} size={18} /></span><span>{label}</span>{counts[href] > 0 && <span className="count" title="Pendientes que requieren atención">{counts[href]}</span>}
              </Link>
            ))}
          </nav>
          <div className="rates">
            <span className="muted">Tasas de cambio</span>
            {currencies.map((c) => <div key={c.id}><span>{c.code}</span><b>{c.rate ? `Bs ${num(c.rate)}` : "Sin tasa"}</b></div>)}
            <button className="btn sm" onClick={() => setRates(true)}>Actualizar tasas</button>
          </div>
          <ThemeSwitch />
          <button className="link out" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
        </aside>
        <main>{children}</main>
        <nav className="tabbar" aria-label="Accesos principales">
          <Link href="/" aria-current={!menu && path === "/" ? "page" : undefined} onClick={() => setMenu(false)}><Icon name="home" />Panel</Link>
          <Link href="/ventas" aria-current={!menu && isAt(path, "/ventas") ? "page" : undefined} onClick={() => setMenu(false)}><Icon name="sales" />Ventas</Link>
          <Link className="add" href="/ventas/nueva" aria-label="Registrar venta" onClick={() => setMenu(false)}><Icon name="plus" size={28} /></Link>
          <Link href="/cobrar" aria-current={!menu && isAt(path, "/cobrar") ? "page" : undefined} onClick={() => setMenu(false)}><Icon name="card" />Cobrar{counts["/cobrar"] > 0 && <span className="count">{counts["/cobrar"]}</span>}</Link>
          <button aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" />{menu ? "Cerrar" : "Más"}</button>
        </nav>
      </div>
      {rates && <RatesModal onClose={() => setRates(false)} />}
      {msg && <div className="toast" role="status">{msg}</div>}
    </AppContext.Provider>
  );
}

export function Brand({ detail }: { detail?: string }) {
  return <div className="brand"><Logo /><div><b>Gesti</b>{detail && <small>{detail}</small>}</div></div>;
}

function NewBusiness({ onDone }: { onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [person, setPerson] = useState("");
  const { busy, error, run } = useSubmit();
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.createBusiness(name, person); await onDone(); }); }}>
        <Brand />
        <h1>Crea tu negocio</h1>
        <Field label="Nombre del negocio"><input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Tu nombre" hint="Aparece en el registro de quién modificó cada dato."><input required value={person} onChange={(e) => setPerson(e.target.value)} /></Field>
        {error && <div className="notice bad" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>Crear negocio</button>
        <button type="button" className="link small" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </form>
    </div>
  );
}
