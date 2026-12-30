import type { Metadata } from "next";
import "@fontsource-variable/archivo/standard.css";
import "./globals.css";

export const metadata: Metadata = { title: "Gesti", description: "Ventas, compras, inventario, cobranzas e IVA de tu negocio." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es-VE"><body>{children}</body></html>;
}
