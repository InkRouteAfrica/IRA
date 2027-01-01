import { supabase, supabaseFetch } from './supabase';

export const auth = supabase.auth;

export const signInWithGoogle = () =>
  supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + import.meta.env.BASE_URL },
  });

export const logOut = () => supabase.auth.signOut();
export const requestEmailVerification = async () => {};
export const requestPasswordReset = (email: string) =>
  supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + import.meta.env.BASE_URL,
  });

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (input.startsWith('/api/')) {
    return supabaseFetch(input, init);
  }
  return fetch(input, init);
}

export async function optionalAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (input.startsWith('/api/')) {
    return supabaseFetch(input, init);
  }
  return fetch(input, init);
}
