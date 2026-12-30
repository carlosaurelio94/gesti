import { createClient } from "@supabase/supabase-js";

// Clave publicable: es segura en el navegador porque la base aplica RLS.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:54321",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "missing-key",
);
