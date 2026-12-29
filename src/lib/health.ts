import { supabase, isSupabaseConfigured } from './supabase';

export interface ConnectionHealth {
  configured: boolean;
  reachable: boolean;
  checkedAt: Date | null;
}

// Verifies the deployed backend actually answers (auth endpoint reachability).
export async function checkBackendHealth(): Promise<ConnectionHealth> {
  if (!isSupabaseConfigured) {
    return { configured: false, reachable: false, checkedAt: new Date() };
  }
  try {
    const { error } = await supabase.auth.getSession();
    return { configured: true, reachable: !error, checkedAt: new Date() };
  } catch {
    return { configured: true, reachable: false, checkedAt: new Date() };
  }
}
