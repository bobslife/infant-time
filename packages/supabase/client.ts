import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_FETCH_MEASURE = "supabase:fetch";
let supabaseClient: SupabaseClient | null = null;

const measureFetch: typeof fetch = async (input, init) => {
  const timing = globalThis.performance;
  const start = timing?.now();

  try {
    return await globalThis.fetch(input, init);
  } finally {
    if (start !== undefined) {
      try {
        // Live observers receive each measure while the timeline retains the latest one.
        timing.clearMeasures(SUPABASE_FETCH_MEASURE);
        timing.measure(SUPABASE_FETCH_MEASURE, { start });
      } catch {
        // Timing must not change the request's result.
      }
    }
  }
};

export function getSupabaseClient(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    return null;
  }

  if (!supabaseClient) {
    supabaseClient = createClient(url, key, {
      global: { fetch: measureFetch },
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    });
  }

  return supabaseClient;
}
