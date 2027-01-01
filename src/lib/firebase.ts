import { supabase, supabaseFetch } from './supabase';

export const auth = supabase.auth;

export function onAuthStateChanged(
  _auth: unknown,
  callback: (user: { uid: string; email: string | null; displayName: string | null; photoURL: string | null; emailVerified: boolean } | null) => void,
) {
  const mapUser = (u: any) =>
    u
      ? {
          uid: u.id,
          email: u.email ?? null,
          displayName: u.user_metadata?.full_name ?? u.email?.split('@')[0] ?? null,
          photoURL: u.user_metadata?.avatar_url ?? null,
          emailVerified: !!u.email_confirmed_at,
        }
      : null;

  supabase.auth.getSession().then(({ data }) => {
    callback(mapUser(data.session?.user));
  });

  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(mapUser(session?.user));
  });

  return () => subscription.unsubscribe();
}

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
