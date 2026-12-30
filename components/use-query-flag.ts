"use client";
import { useEffect } from "react";

/** Lee un parámetro de la URL una sola vez y lo limpia (p. ej. ?nuevo=1 abre el formulario). */
export function useQueryFlag(name: string, on: (value: string) => void) {
  useEffect(() => {
    const url = new URL(window.location.href);
    const v = url.searchParams.get(name);
    if (!v) return;
    on(v);
    url.searchParams.delete(name);
    window.history.replaceState(null, "", url.pathname + url.search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
