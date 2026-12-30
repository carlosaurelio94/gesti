"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/icons";
import { Field, useSubmit } from "@/components/ui";
import { supabase } from "@/lib/supabase";

type Mode = "in" | "up" | "forgot" | "reset";
const TEXT: Record<Mode, [string, string]> = {
  in: ["Entra a tu negocio", "Entrar"], up: ["Crea tu cuenta", "Crear cuenta"], forgot: ["Recupera tu acceso", "Enviar enlace"], reset: ["Elige una contraseña nueva", "Guardar contraseña"],
};
const ERRORS: [RegExp, string][] = [
  [/invalid login/i, "El correo o la contraseña no coinciden."], [/not confirmed/i, "Confirma tu correo primero: te enviamos un enlace al registrarte."],
  [/already registered/i, "Ese correo ya tiene cuenta. Entra con tu contraseña."], [/rate limit|security purposes/i, "Demasiados intentos seguidos. Espera unos minutos."],
  [/password/i, "La contraseña no es válida: usa al menos 8 caracteres y que sea distinta de la anterior."], [/fetch|network/i, "No hay conexión con el servidor."],
];

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const { busy, error, setError, run } = useSubmit();

  useEffect(() => {
    const recovering = window.location.hash.includes("type=recovery");
    if (recovering) setMode("reset");
    const { data } = supabase.auth.onAuthStateChange((ev, session) => {
      if (ev === "PASSWORD_RECOVERY") setMode("reset");
      else if (session && !recovering && ev !== "USER_UPDATED") router.replace("/");
    });
    return () => data.subscription.unsubscribe();
  }, [router]);

  const go = (m: Mode) => { setMode(m); setError(null); setInfo(null); };
  const submit = () => run(async () => {
    setInfo(null);
    const site = window.location.origin;
    const { data, error } =
      mode === "in" ? await supabase.auth.signInWithPassword({ email, password })
      : mode === "up" ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: site } })
      : mode === "forgot" ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${site}/login` })
      : await supabase.auth.updateUser({ password });
    if (error) throw new Error(ERRORS.find(([re]) => re.test(error.message))?.[1] ?? error.message);
    if (mode === "reset") router.replace("/");
    if (mode === "forgot") setInfo("Si ese correo tiene cuenta, te llegará un enlace para cambiar la contraseña.");
    if (mode === "up" && !(data as { session?: unknown }).session) setInfo("Te enviamos un correo. Abre el enlace para confirmar tu cuenta y después entra aquí.");
  });
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="brand"><Logo size={48} /><div><b>Gesti</b></div></div>
        <h2>{TEXT[mode][0]}</h2>
        {mode !== "reset" && <Field label="Correo"><input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>}
        {mode !== "forgot" && <Field label="Contraseña" hint={mode === "in" ? undefined : "Mínimo 8 caracteres."}><input type="password" required minLength={mode === "in" ? undefined : 8} autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        {error && <div className="notice bad" role="alert">{error}</div>}
        {info && <div className="notice good" role="status">{info}</div>}
        <button className="btn primary big" disabled={busy}>{TEXT[mode][1]}</button>
        <div className="row between small">
          {mode === "in" ? <><button type="button" className="link" onClick={() => go("up")}>Crear una cuenta</button><button type="button" className="link" onClick={() => go("forgot")}>Olvidé mi contraseña</button></>
            : <button type="button" className="link" onClick={() => go("in")}>Ya tengo cuenta</button>}
        </div>
      </form>
    </div>
  );
}
