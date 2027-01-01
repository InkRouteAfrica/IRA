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

  // 1. Current user profile (/api/me or /api/auth/sync)
  if (path === '/api/me' || path === '/api/auth/sync') {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return jsonResponse({ error: 'Not signed in' }, 401);

    let { data: profile } = await supabase.from('users').select('*').eq('uid', user.id).single();
    if (!profile) {
      const { data: created } = await supabase
        .from('users')
        .insert({
          uid: user.id,
          email: user.email || '',
          display_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Reader',
          avatar_url: user.user_metadata?.avatar_url || null,
          email_verified: !!user.email_confirmed_at,
        })
        .select()
        .single();
      profile = created;
    }
    return jsonResponse({ user: profile, profile });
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
