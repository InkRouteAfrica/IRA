import { createClient } from '@supabase/supabase-js';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com{pdfjsLib.version}/build/pdf.worker.min.mjs`;

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mapBook(b: any) {
  return {
    ...b,
    authorId: b.author_id,
    authorName: b.author?.display_name || 'InkRoute Author',
    coverUrl: b.cover_url,
    coverTheme: b.cover_theme,
    manuscriptFilename: b.manuscript_filename,
    rejectionFeedback: b.rejection_feedback,
    isFeatured: b.is_featured,
    monetizationTier: b.monetization_tier,
    priceCents: b.price_cents,
    royaltyPercent: b.royalty_percent,
    sponsorName: b.sponsor_name,
    wordCount: b.word_count,
    readCount: b.read_count,
    ratingAvg: b.rating_avg,
    ratingCount: b.rating_count,
    publishedAt: b.published_at,
    createdAt: b.created_at,
  };
}

async function getCurrentDbUser() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from('users').select('*').eq('uid', user.id).maybeSingle();
  return profile;
}

async function extractPdfChapters(file: File) {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  let fullText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map((item: any) => ('str' in item ? item.str : ''));
    fullText += strings.join(' ') + '\n\n';
  }

  const cleaned = fullText.replace(/\r/g, '').trim();
  const chapterRegex = /(?:^|\n)\s*(chapter\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)[^\n]*)/gi;
  const parts = cleaned.split(chapterRegex).filter((p) => p.trim().length > 0);

  const chapters: { chapterNumber: number; title: string; content: string; wordCount: number }[] = [];
  if (parts.length > 1) {
    let num = 1;
    for (let i = 0; i < parts.length; i += 2) {
      const heading = parts[i].trim();
      const bodyText = (parts[i + 1] || '').trim();
      const words = bodyText.split(/\s+/).filter(Boolean).length;
      chapters.push({ chapterNumber: num++, title: heading, content: bodyText, wordCount: words });
    }
  } else {
    const words = cleaned.split(/\s+/).filter(Boolean).length;
    chapters.push({
      chapterNumber: 1,
      title: 'Chapter One',
      content: cleaned || 'Extracted text appears here. You may edit or add chapters below.',
      wordCount: words,
    });
  }

  const totalWords = chapters.reduce((acc, c) => acc + c.wordCount, 0);
  return {
    filename: file.name,
    pageCount: pdf.numPages,
    totalWords,
    chapters,
  };
}

export async function supabaseFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input, window.location.origin);
  const path = url.pathname;
  const method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};

  // 1. Current user profile & role sync
  if (path === '/api/me' || path === '/api/auth/sync' || path === '/api/users/me' || path === '/api/profile') {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return jsonResponse({ error: 'Not signed in' }, 401);

    const email = (user.email || '').toLowerCase();
    const isAdminEmail = ['preciousjace715@gmail.com', 'preciousjace15@gmail.com'].includes(email);

    const { data: invite } = await supabase
      .from('judge_invitations')
      .select('*')
      .eq('email', email)
      .eq('status', 'pending')
      .maybeSingle();

    let { data: profile } = await supabase.from('users').select('*').eq('uid', user.id).maybeSingle();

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

  // 2. PDF Manuscript Extraction (/api/manuscripts/extract)
  if (path === '/api/manuscripts/extract' && method === 'POST') {
    try {
      if (!(init.body instanceof FormData)) {
        return jsonResponse({ error: 'No PDF file provided.' }, 400);
      }
      const file = init.body.get('file');
      if (!(file instanceof File)) {
        return jsonResponse({ error: 'Invalid PDF file.' }, 400);
      }
      const extracted = await extractPdfChapters(file);
      return jsonResponse(extracted);
    } catch (err) {
      return jsonResponse({ error: err instanceof Error ? err.message : 'PDF extraction failed.' }, 500);
    }
  }

  // 3. Books: List (public catalog, ?mine=true for writer, or ?status=all for admin)
  if (path === '/api/books' && method === 'GET') {
    const mine = url.searchParams.get('mine') === 'true';
    const includeAll = url.searchParams.get('all') === 'true' || url.searchParams.get('status') === 'all';
    const genre = url.searchParams.get('genre');
    const search = url.searchParams.get('search') || url.searchParams.get('q');

    let query = supabase
      .from('books')
      .select('*, author:users!books_author_id_fkey(id, display_name, avatar_url, country, bio, is_featured_author)')
      .order('created_at', { ascending: false });

    if (mine) {
      const me = await getCurrentDbUser();
      if (!me) return jsonResponse({ books: [] });
      query = query.eq('author_id', me.id);
    } else if (!includeAll) {
      query = query.eq('status', 'published');
    }

    if (genre && genre !== 'All') query = query.eq('genre', genre);
    if (search) query = query.ilike('title', `%${search}%`);

    const { data, error } = await query;
    if (error) return jsonResponse({ error: error.message }, 500);

    const formatted = (data || []).map(mapBook);
    return jsonResponse({ books: formatted, items: formatted });
  }

  // 4. Submit New Book Manuscript (/api/books POST)
  if (path === '/api/books' && method === 'POST') {
    const me = await getCurrentDbUser();
    if (!me) return jsonResponse({ error: 'Please sign in to submit a manuscript.' }, 401);

    const slugBase = (body.title || 'untitled')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase}-${Date.now().toString(36)}`;
    const chaps = Array.isArray(body.chapters) ? body.chapters : [];
    const totalWords = chaps.reduce(
      (sum: number, c: any) => sum + (c.wordCount || String(c.content || '').split(/\s+/).filter(Boolean).length),
      0,
    );

    const { data: createdBook, error: bookErr } = await supabase
      .from('books')
      .insert({
        slug,
        title: body.title,
        subtitle: body.subtitle || '',
        description: body.description || '',
        author_id: me.id,
        genre: body.genre || 'Literary Fiction',
        language: body.language || 'English',
        cover_url: body.coverUrl || null,
        cover_theme: body.coverTheme || 'walnut',
        manuscript_filename: body.manuscriptFilename || null,
        status: 'pending',
        word_count: totalWords,
      })
      .select('*, author:users!books_author_id_fkey(*)')
      .single();

    if (bookErr || !createdBook) {
      return jsonResponse({ error: bookErr?.message || 'Failed to save manuscript.' }, 500);
    }

    if (chaps.length > 0) {
      await supabase.from('chapters').insert(
        chaps.map((c: any, idx: number) => ({
          book_id: createdBook.id,
          chapter_number: c.chapterNumber || idx + 1,

title: c.title || Chapter ${idx + 1},
content: c.content || '',
word_count: c.wordCount || String(c.content || '').split(/\s+/).filter(Boolean).length,
})),
);
}
return jsonResponse({ book: mapBook(createdBook) }, 201);
}
// 5. Single Book & Chapters (/api/books/:slugOrId)
const bookMatch = path.match(/^/api/books/([^/]+)$/);
if (bookMatch) {
const idOrSlug = decodeURIComponent(bookMatch[1]);
const isNumeric = /^\d+$/.test(idOrSlug);
if (method === 'GET') {
  const { data: book, error } = await supabase
.from('books')
.select(', author:users!books_author_id_fkey()')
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
book: mapBook(book),
chapters: (chaps || []).map((c: any) => ({
...c,
bookId: c.book_id,
chapterNumber: c.chapter_number,
wordCount: c.word_count,
})),
reviews: revs || [],
});
}
if (method === 'DELETE' && isNumeric) {
await supabase.from('books').delete().eq('id', Number(idOrSlug));
return jsonResponse({ ok: true });
}
if ((method === 'PATCH' || method === 'PUT') && isNumeric) {
const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
if (body.status) {
updates.status = body.status;
if (body.status === 'published') updates.published_at = new Date().toISOString();
}
if (typeof body.rejectionFeedback === 'string') updates.rejection_feedback = body.rejectionFeedback;
if (typeof body.isFeatured === 'boolean') updates.is_featured = body.isFeatured;
if (body.title) updates.title = body.title;
if (body.description) updates.description = body.description;
const { data: updated } = await supabase
.from('books')
.update(updates)
.eq('id', Number(idOrSlug))
.select(', author:users!books_author_id_fkey()')
.single();
return jsonResponse({ book: updated ? mapBook(updated) : null });
}
}
// 6. Admin Overview (/api/admin/overview or /api/admin/books)
if (path.startsWith('/api/admin')) {
const [{ data: allBooks }, { data: allUsers }, { data: allComps }, { data: invites }] = await Promise.all([
supabase.from('books').select(', author:users!books_author_id_fkey()').order('created_at', { ascending: false }),
supabase.from('users').select('').order('created_at', { ascending: false }),
supabase.from('competitions').select('').order('created_at', { ascending: false }),
supabase.from('judge_invitations').select('*').order('created_at', { ascending: false }),
]);
return jsonResponse({
books: (allBooks || []).map(mapBook),
users: (allUsers || []).map((u: any) => ({ ...u, displayName: u.display_name, avatarUrl: u.avatar_url })),
competitions: allComps || [],
invitations: invites || [],
reports: [],
});
// 7. Featured Authors, Discussions, Competitions
if (path === '/api/authors' && method === 'GET') {
const { data } = await supabase.from('users').select('*').eq('role', 'writer');
return jsonResponse({ authors: (data || []).map((u: any) => ({ ...u, displayName: u.display_name, avatarUrl: u.avatar_url })) });
}
if (path === '/api/discussions' && method === 'GET') {
const { data } = await supabase
.from('discussions')
.select('*, author:users!discussions_author_id_fkey(id, display_name, avatar_url)')
.order('created_at', { ascending: false });
return jsonResponse({ discussions: data || [] });
}
if (path === '/api/competitions' && method === 'GET') {
const { data } = await supabase.from('competitions').select('*').order('deadline', { ascending: true });
return jsonResponse({ competitions: data || [] });
}
if (path.startsWith('/api/reading-list')) return jsonResponse({ items: [], readingList: [] });
if (path.startsWith('/api/notifications')) return jsonResponse({ notifications: [], unreadCount: 0 });
if (method === 'GET') return jsonResponse({});
return jsonResponse({ ok: true, ...body });
} 
