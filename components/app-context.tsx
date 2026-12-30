"use client";
import { createContext, useContext } from "react";
import type { Business, Currency, Member } from "@/lib/types";

export type AppState = {
  userId: string;
  business: Business;
  members: Member[];
  currencies: Currency[];
  isOwner: boolean;
  today: string;
  memberName: (id: string | null) => string;
  /** Recarga negocio, monedas, miembros y avisos. */
  refresh: () => Promise<void>;
  toast: (text: string) => void;
};
export const AppContext = createContext<AppState | null>(null);
export function useApp() {
  const v = useContext(AppContext);
  if (!v) throw new Error("useApp fuera de AppShell");
  return v;
}
