import type { Metadata } from "next";
import "@fontsource-variable/archivo/standard.css";
import { themeScript } from "@/components/theme-script";
import "./globals.css";

export const metadata: Metadata = { title: "Gesti", description: "Ventas, compras, inventario, cobranzas e IVA de tu negocio." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-VE" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  );
}
