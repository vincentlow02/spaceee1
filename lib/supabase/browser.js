'use client';

import { createBrowserClient } from '@supabase/ssr';

let client;
let initialization;
export function browserSupabase() {
  return client ??= createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

export function ensureGuest() {
  if (!initialization) {
    const initialize = async () => {
      const supabase = browserSupabase();
      const {data, error} = await supabase.auth.getSession();
      if (error) throw error;
      if (data.session) return data.session.user;
      const signed = await supabase.auth.signInAnonymously();
      if (signed.error) throw signed.error;
      return signed.data.user;
    };
    // Serialize first visits across tabs, in addition to Strict Mode callers.
    initialization = (navigator.locks
      ? navigator.locks.request('spaceee-guest-init', initialize)
      : initialize()).finally(() => {initialization = null;});
  }
  return initialization;
}
