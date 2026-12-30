"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

type Loaded = { userId: string; business: Business; businesses: Business[]; members: Member[]; currencies: Currency[] };

// El negocio activo se recuerda por pestaña (al recargar) y por dispositivo (al abrir una nueva).
const activeKey = (userId: string) => `gesti-negocio:${userId}`;
const readActive = (userId: string) => { try { return sessionStorage.getItem(activeKey(userId)) ?? localStorage.getItem(activeKey(userId)); } catch { return null; } };
const saveActive = (userId: string, id: string, device: boolean) => {
  try { sessionStorage.setItem(activeKey(userId), id); if (device) localStorage.setItem(activeKey(userId), id); } catch { /* sin almacenamiento: dura esta visita */ }
};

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

  // El negocio activo vive en cada pestaña: elegir otro en una no cambia lo que se está cargando en las demás.
  const active = useRef<string | null>(null);
  const seq = useRef(0);

  /** Devuelve el error, si lo hubo. Solo se aplica la carga más reciente. */
  const load = useCallback(async (invitations: boolean, chosen = false): Promise<string | null> => {
    const turn = ++seq.current;
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { router.replace("/login"); return null; }
      const userId = data.session.user.id;
      let list = await api.businesses();
      const own = list[0]?.id; // sin elección previa se abre el que ya usaba, no uno al que recién lo invitan
      if (invitations || !list.length) {
        const before = list;
        // Con un negocio ya disponible, un fallo al revisar invitaciones no impide trabajar: se reintenta en la próxima carga.
        const accepted = await api.acceptInvitations().catch((e) => { if (before.length) return 0; throw e; });
        if (accepted > 0) {
          list = await api.businesses();
          const joined = list.filter((b) => !before.some((x) => x.id === b.id)).map((b) => b.name);
          if (joined.length) toast(`Ya tienes acceso a ${joined.join(", ")}.${list.length > 1 ? " Puedes cambiar de negocio en el menú." : ""}`);
        }
      }
      if (turn !== seq.current) return null;
      const saved = active.current ?? readActive(userId);
      const wanted = saved ?? own;
      const business = list.find((b) => b.id === wanted) ?? list[0];
      if (!business) { active.current = null; setState("new"); return null; }
      const now = getToday();
      const [members, currencies, owed, due] = await Promise.all([
        api.members(business.id), api.currencies(business.id), api.dueReminders(business.id, now), api.payables(business.id, addDays(now, business.payable_alert_days)),
      ]);
      if (turn !== seq.current) return null;
      if (wanted && wanted !== business.id) toast(`Ya no tienes acceso al negocio que usabas. Se abrió ${business.name}.`);
      // Un refresco en segundo plano no cambia lo recordado para el dispositivo; elegir otro negocio, sí.
      saveActive(userId, business.id, chosen || saved !== business.id);
      active.current = business.id;
      setToday(now); setCounts({ "/cobrar": owed.length, "/compras": due.length }); setError(null);
      setState({ userId, business, businesses: list, members, currencies });
      return null;
    } catch (e) {
      const text = (e as Error).message;
      if (turn === seq.current) setError(text);
      return text;
    }
  }, [router, toast]);
  const open = useCallback(async () => { await load(true); }, [load]);
  const refresh = useCallback(async () => { await load(false); }, [load]);
  const choose = async (id: string) => {
    const previous = active.current;
    active.current = id;
    const failed = await load(false, true);
    if (failed && active.current === id) { active.current = previous; toast(`No se pudo cambiar de negocio. ${failed}`); }
  };

  useEffect(() => {
    open();
    const { data } = supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") router.replace("/login"); });
    // Al volver a la pestaña se actualizan los avisos (y la fecha, si cambió el día) y se aceptan invitaciones nuevas.
    const onShow = () => { if (document.visibilityState === "visible") open(); };
    document.addEventListener("visibilitychange", onShow);
    return () => { data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onShow); };
  }, [open, router]);
  useEffect(() => setMenu(false), [path]);

  if (error && typeof state === "string") return <div className="auth"><div className="notice bad" role="alert">{error} <button className="link" onClick={open}>Reintentar</button></div></div>;
  if (state === "loading") return <div className="auth" role="status">Abriendo Gesti…</div>;
  if (state === "new") return <NewBusiness onDone={refresh} />;

  const { business, businesses, members, currencies, userId } = state;
  const several = businesses.length > 1;
  const memberName = (id: string | null) => {
    if (!id) return "el sistema";
    const m = members.find((x) => x.user_id === id);
    return m ? m.full_name || m.email : "un usuario que ya no está";
  };
  return (
    <AppContext.Provider value={{ userId, business, members, currencies, today, memberName, refresh, toast, isOwner: members.some((m) => m.user_id === userId && m.role === "owner") }}>
      <div className="shell">
        <aside className={`side ${menu ? "open" : ""}`}>
          <Brand detail={several ? undefined : business.name} />
          {several && (
            <Field label="Negocio activo">
              <select value={business.id} onChange={(e) => choose(e.target.value)}>
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
          )}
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
        <main>
          {several && <p className="where">{business.name}</p>}
          {/* La clave reinicia la pantalla al cambiar de negocio: no quedan datos ni formularios del anterior. */}
          <Fragment key={business.id}>{children}</Fragment>
        </main>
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
