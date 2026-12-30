# Gesti

Gestión de negocios: ventas, compras, inventario, cuentas por cobrar e IVA. Next.js + TypeScript, Supabase (Postgres, Auth, Storage) y Vercel.

## Correr en local

```bash
cp .env.example .env.local   # URL y clave publicable de Supabase
npm install
npm run dev
```

## Estructura

| Carpeta | Contenido |
|---|---|
| `app/(app)` | Una carpeta por módulo |
| `components` | Interfaz compartida, sesión y contexto del negocio |
| `app/globals.css` | Sistema visual: colores por módulo (claro y oscuro), tipografía y componentes |
| `lib/api.ts` | Único punto de acceso a la base |
| `lib/import.ts` | Lectura, mapeo y validación de CSV/XLSX |
| `supabase/migrations` | Esquema, permisos, funciones y métricas |
| `supabase/tests` | Pruebas de cálculos y aislamiento entre negocios |

## Reglas de negocio

- La moneda base es el bolívar. Cada operación guarda la tasa con la que se registró.
- **Contado**: los pagos deben sumar el total; se puede dividir entre varios métodos. **Crédito**: si el cliente paga menos que el total, la diferencia queda "Por cobrar" y crea la cuenta en ese módulo. El tipo se deduce de ese saldo.
- Una persona puede pertenecer a varios negocios: elige el activo en el menú y se recuerda por dispositivo. Las invitaciones pendientes se aceptan solas al abrir la app o al volver a la pestaña.
- **IVA** = IVA de ventas − IVA de compras, en bolívares. Las compras exoneradas aportan 0.
- **Ganancia bruta** = ventas sin IVA − costo de lo vendido. Las ventas importadas no suman ganancia (no se conoce su costo) y los conceptos fuera de inventario se toman con costo 0.
- Una compra con productos sube el stock y reemplaza el precio de costo.
- Las ventas y compras no se borran: se anulan y el stock se revierte.
- Recordatorios: al marcar "Ya lo envié", la próxima fecha es hoy + frecuencia. El envío por WhatsApp es manual.

## Seguridad y auditoría

- Todas las tablas tienen `created_at`, `updated_at`, `created_by` y `updated_by`, completadas por un trigger que ignora lo que mande el cliente.
- RLS separa los negocios. Ventas, compras, cobros y stock solo se escriben mediante funciones que verifican pertenencia.
- Las facturas van a un bucket privado limitado a 2 MB y a JPG, PNG o PDF.

## Pruebas de la base

En una base Supabase local (`supabase start`), nunca en producción:

```bash
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/core.sql
```
