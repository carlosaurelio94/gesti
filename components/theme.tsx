"use client";
import { useEffect, useState } from "react";
import { THEME_KEY } from "./theme-script";
import { Seg } from "./ui";

type Theme = "auto" | "light" | "dark";

const stored = (): Theme => {
  try { const t = localStorage.getItem(THEME_KEY); return t === "light" || t === "dark" ? t : "auto"; } catch { return "auto"; }
};

/** Se muestra dentro del shell, que ya se dibuja en el navegador. "Auto" sigue al dispositivo. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(stored);
  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.setAttribute("data-theme", theme === "auto" ? (system.matches ? "dark" : "light") : theme);
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [theme]);
  const choose = (t: Theme) => {
    setTheme(t);
    try { if (t === "auto") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch { /* sin almacenamiento: dura esta visita */ }
  };
  return <div className="theme"><span className="muted">Apariencia</span><Seg label="Apariencia" value={theme} onChange={choose} options={[["light", "Claro"], ["dark", "Oscuro"], ["auto", "Auto"]]} /></div>;
}
