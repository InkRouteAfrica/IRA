import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function supabaseFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input, window.location.origin);
  const path = url.pathname;
  const method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};

    // 1. Current user profile (/api/me, /api/auth/sync, or role/profile update)
  if (path === '/api/me' || path === '/api/auth/sync' || path === '/api/users/me' || path === '/api/profile') {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return jsonResponse({ error: 'Not signed in' }, 401);

    const email = (user.email || '').toLowerCase();
    const isAdminEmail = ['preciousjace715@gmail.com', 'preciousjace15@gmail.com'].includes(email);

    // Check if this email has a pending judge invitation
    const { data: invite } = await supabase
      .from('judge_invitations')
      .select('*')
      .eq('email', email)
      .eq('status', 'pending')
      .maybeSingle();

    let { data: profile } = await supabase.from('users').select('*').eq('uid', user.id).single();

    if (!profile) {
      const assignedRole = isAdminEmail ? 'admin' : invite ? 'judge' : (body.role || 'reader');
      const { data: created } = await supabase
        .from('users')
        .insert({
          uid: user.id,
          email: user.email || '',
          display_name: user.user_metadata?.full_name || email.split('@')[0] || 'Reader',
          role: assignedRole,
          onboarding_complete: isAdminEmail || !!invite || !!body.onboardingComplete,
          avatar_url: user.user_metadata?.avatar_url || null,
          email_verified: !!user.email_confirmed_at,
        })
        .select()
        .single();
      profile = created;
    } else if (method === 'PATCH' || method === 'PUT' || method === 'POST') {
      // Handle Reader / Writer onboarding selection or profile edits
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.role && ['reader', 'writer'].includes(body.role) && profile.role !== 'admin') {
        updates.role = body.role;
      }
      if (typeof body.onboardingComplete === 'boolean') updates.onboarding_complete = body.onboardingComplete;
      if (typeof body.displayName === 'string') updates.display_name = body.displayName;
      if (typeof body.bio === 'string') updates.bio = body.bio;
      if (typeof body.country === 'string') updates.country = body.country;

      const { data: updated } = await supabase
        .from('users')
        .update(updates)
        .eq('id', profile.id)
        .select()
        .single();
      if (updated) profile = updated;
    } else if (isAdminEmail && profile.role !== 'admin') {
      const { data: promoted } = await supabase
        .from('users')
        .update({ role: 'admin', onboarding_complete: true })
        .eq('id', profile.id)
        .select()
        .single();
      if (promoted) profile = promoted;
    } else if (invite && profile.role !== 'judge' && profile.role !== 'admin') {
      await supabase
        .from('judge_invitations')
        .update({ status: 'accepted', accepted_at: new Date().toISOString() })
        .eq('id', invite.id);
      const { data: promoted } = await supabase
        .from('users')
        .update({ role: 'judge', onboarding_complete: true })
        .eq('id', profile.id)
        .select()
        .single();
      if (promoted) profile = promoted;
    }

    const mappedUser = profile
      ? {
          ...profile,
          displayName: profile.display_name,
          avatarUrl: profile.avatar_url,
          socialLinks: profile.social_links,
          emailVerified: profile.email_verified,
          isFeaturedAuthor: profile.is_featured_author,
          onboardingComplete: profile.onboarding_complete,
        }
      : null;

    return jsonResponse({ user: mappedUser, profile: mappedUser });
  }


  // 2. Catalog & Books (/api/books)
  if (path === '/api/books' && method === 'GET') {
    const genre = url.searchParams.get('genre');
    const search = url.searchParams.get('search') || url.searchParams.get('q');

    let query = supabase
      .from('books')
      .select('*, author:users!books_author_id_fkey(id, display_name, avatar_url, country, bio, is_featured_author)')
      .eq('status', 'published')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false });

    if (genre && genre !== 'All') query = query.eq('genre', genre);
    if (search) query = query.ilike('title', `%${search}%`);

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message }, 500);

    const formatted = (data || []).map((b: any) => ({
      ...b,
      authorId: b.author_id,
      authorName: b.author?.display_name || 'InkRoute Author',
      coverUrl: b.cover_url,
      coverTheme: b.cover_theme,
      wordCount: b.word_count,
      readCount: b.read_count,
      ratingAvg: b.rating_avg,
      ratingCount: b.rating_count,
      isFeatured: b.is_featured,
      monetizationTier: b.monetization_tier,
      priceCents: b.price_cents,
      publishedAt: b.published_at,
    }));

    return jsonResponse({ books: formatted, items: formatted });
  }

  // 3. Single Book & Chapters (/api/books/:slugOrId)
  const bookMatch = path.match(/^\/api\/books\/([^/]+)$/);
  if (bookMatch && method === 'GET') {
    const idOrSlug = decodeURIComponent(bookMatch[1]);
    const isNumeric = /^\d+$/.test(idOrSlug);
    const { data: book, error } = await supabase
      .from('books')
      .select('*, author:users!books_author_id_fkey(*)')
      .eq(isNumeric ? 'id' : 'slug', isNumeric ? Number(idOrSlug) : idOrSlug)
      .single();

    if (error || !book) return jsonResponse({ error: 'Book not found' }, 404);

    const { data: chaps } = await supabase
      .from('chapters')
      .select('*')
      .eq('book_id', book.id)
      .order('chapter_number', { ascending: true });

    const { data: revs } = await supabase
      .from('reviews')
      .select('*, user:users!reviews_user_id_fkey(id, display_name, avatar_url)')
      .eq('book_id', book.id)
      .order('created_at', { ascending: false });

    return jsonResponse({
      book: { ...book, authorName: book.author?.display_name || 'InkRoute Author' },
      chapters: chaps || [],
      reviews: revs || [],
    });
  }

  // 4. Featured Authors (/api/authors)
  if (path === '/api/authors' && method === 'GET') {
    const { data } = await supabase.from('users').select('*').eq('role', 'writer');
    return jsonResponse({ authors: data || [] });
  }

  // 5. Discussions (/api/discussions)
  if (path === '/api/discussions' && method === 'GET') {
    const { data } = await supabase
      .from('discussions')
      .select('*, author:users!discussions_author_id_fkey(id, display_name, avatar_url)')
      .order('created_at', { ascending: false });
    return jsonResponse({ discussions: data || [] });
  }

  // 6. Competitions (/api/competitions)
  if (path === '/api/competitions' && method === 'GET') {
    const { data } = await supabase.from('competitions').select('*').order('deadline', { ascending: true });
    return jsonResponse({ competitions: data || [] });
  }

  // 7. Reading List / Notifications fallback
  if (path.startsWith('/api/reading-list')) return jsonResponse({ items: [], readingList: [] });
  if (path.startsWith('/api/notifications')) return jsonResponse({ notifications: [], unreadCount: 0 });

  // Safe empty fallback for any secondary endpoint
  if (method === 'GET') return jsonResponse({});
  return jsonResponse({ ok: true, ...body });
}
