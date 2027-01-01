
import { createClient } from '@supabase/supabase-js';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || '',
  import.meta.env.VITE_SUPABASE_ANON_KEY || ''
);

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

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

async function getMe() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from('users')
    .select('*')
    .eq('uid', user.id)
    .maybeSingle();

  return data;
}

async function extractPdf(file: File) {
  const pdf = await pdfjsLib.getDocument({
    data: await file.arrayBuffer()
  }).promise;

  let fullText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    fullText += content.items
      .map((item: any) => ('str' in item ? item.str : ''))
      .join(' ') + '\n\n';
  }

  const cleaned = fullText.replace(/\r/g, '').trim();

  const rx = new RegExp(
    '(?:^|\\n)\\s*(chapter\\s+(?:\\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten)[^\\n]*)',
    'gi'
  );

  const parts = cleaned.split(rx).filter((p) => p.trim().length > 0);
  const chapters: any[] = [];

  if (parts.length > 1) {
    for (let i = 0; i < parts.length; i += 2) {
      const content = (parts[i + 1] || '').trim();

      chapters.push({
        chapterNumber: chapters.length + 1,
        title: parts[i].trim(),
        content,
        wordCount: content.split(/\s+/).filter(Boolean).length,
      });
    }
  } else {
    chapters.push({
      chapterNumber: 1,
      title: 'Chapter One',
      content: cleaned,
      wordCount: cleaned.split(/\s+/).filter(Boolean).length,
    });
  }

  const totalWords = chapters.reduce(
    (acc, c) => acc + c.wordCount,
    0
  );

  return {
    filename: file.name,
    pageCount: pdf.numPages,
    totalWords,
    chapters
  };
}

export async function supabaseFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const url = new URL(input, window.location.origin);
  const path = url.pathname;
  const method = (init.method || 'GET').toUpperCase();
  const body = typeof init.body === 'string'
    ? JSON.parse(init.body)
    : {};

  if (
    ['/api/me', '/api/auth/sync', '/api/users/me', '/api/profile'].includes(path)
  ) {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return json({ error: 'Not signed in' }, 401);

    const email = (user.email || '').toLowerCase();

    const isAdmin = [
      'preciousjace715@gmail.com',
      'preciousjace15@gmail.com'
    ].includes(email);

    const { data: invite } = await supabase
      .from('judge_invitations')
      .select('*')
      .eq('email', email)
      .eq('status', 'pending')
      .maybeSingle();

    let { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('uid', user.id)
      .maybeSingle();

    if (!profile) {
      const { data: created } = await supabase
        .from('users')
        .insert({
          uid: user.id,
          email: user.email || '',
          display_name:
            user.user_metadata?.full_name ||
            email.split('@')[0] ||
            'Reader',
          role: isAdmin
            ? 'admin'
            : invite
              ? 'judge'
              : (body.role || 'reader'),
          onboarding_complete:
            isAdmin || !!invite || !!body.onboardingComplete,
          avatar_url: user.user_metadata?.avatar_url || null,
          email_verified: !!user.email_confirmed_at,
        })
        .select()
        .single();

      profile = created;
    } else if (
      method === 'PATCH' ||
      method === 'PUT' ||
      method === 'POST'
    ) {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString()
      };

      if (
        body.role &&
        ['reader', 'writer'].includes(body.role) &&
        profile.role !== 'admin'
      ) {
        updates.role = body.role;
      }

      if (typeof body.onboardingComplete === 'boolean') {
        updates.onboarding_complete = body.onboardingComplete;
      }

      if (typeof body.displayName === 'string') {
        updates.display_name = body.displayName;
      }

      if (typeof body.bio === 'string') updates.bio = body.bio;
      if (typeof body.country === 'string') updates.country = body.country;

      const { data: updated } = await supabase
        .from('users')
        .update(updates)
        .eq('id', profile.id)
        .select()
        .single();

      if (updated) profile = updated;
    } else if (isAdmin && profile.role !== 'admin') {
      const { data: promoted } = await supabase
        .from('users')
        .update({
          role: 'admin',
          onboarding_complete: true
        })
        .eq('id', profile.id)
        .select()
        .single();

      if (promoted) profile = promoted;
    }

    const mapped = profile ? {
      ...profile,
      displayName: profile.display_name,
      avatarUrl: profile.avatar_url,
      socialLinks: profile.social_links,
      emailVerified: profile.email_verified,
      isFeaturedAuthor: profile.is_featured_author,
      onboardingComplete: profile.onboarding_complete,
    } : null;

    return json({ user: mapped, profile: mapped });
  }

  if (path === '/api/manuscripts/extract' && method === 'POST') {
    if (!(init.body instanceof FormData)) {
      return json({ error: 'No PDF provided.' }, 400);
    }

    const file = init.body.get('file');

    if (!(file instanceof File)) {
      return json({ error: 'Invalid PDF file.' }, 400);
    }

    try {
      return json(await extractPdf(file));
    } catch (e) {
      return json({
        error: e instanceof Error
          ? e.message
          : 'PDF extraction failed.'
      }, 500);
    }
  }

  if (path === '/api/books' && method === 'GET') {
    const mine = url.searchParams.get('mine') === 'true';

    const all =
      url.searchParams.get('all') === 'true' ||
      url.searchParams.get('status') === 'all';

    const genre = url.searchParams.get('genre');
    const search =
      url.searchParams.get('search') ||
      url.searchParams.get('q');

    let query = supabase
      .from('books')
      .select('*, author:users!books_author_id_fkey(id, display_name, avatar_url, country, bio, is_featured_author)')
      .order('created_at', { ascending: false });

    if (mine) {
      const me = await getMe();

      if (!me) return json({ books: [] });

      query = query.eq('author_id', me.id);
    } else if (!all) {
      query = query.eq('status', 'published');
    }

    if (genre && genre !== 'All') {
      query = query.eq('genre', genre);
    }

    if (search) {
      query = query.ilike('title', `%${search}%`);
    }

    const { data, error } = await query;

    if (error) return json({ error: error.message }, 500);

    const books = (data || []).map(mapBook);

    return json({ books, items: books });
  }

  if (path === '/api/books' && method === 'POST') {
    const me = await getMe();

    if (!me) return json({ error: 'Please sign in first.' }, 401);

    const slug =
      `${(body.title || 'untitled').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;

    const chaps = Array.isArray(body.chapters)
      ? body.chapters
      : [];

    const totalWords = chaps.reduce(
      (s: number, c: any) =>
        s + (
          c.wordCount ||
          String(c.content || '').split(/\s+/).filter(Boolean).length
        ),
      0
    );

    const { data: book, error } = await supabase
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

    if (error || !book) {
      return json({
        error: error?.message || 'Save failed.'
      }, 500);
    }

    if (chaps.length > 0) {
      await supabase
        .from('chapters')
        .insert(
          chaps.map((c: any, idx: number) => ({
            book_id: book.id,
            chapter_number: c.chapterNumber || idx + 1,
            title: c.title || `Chapter ${idx + 1}`,
            content: c.content || '',
            word_count:
              c.wordCount ||
              String(c.content || '').split(/\s+/).filter(Boolean).length,
          }))
        );
    }

    return json({ book: mapBook(book) }, 201);
  }

  const bookMatch = path.match(/^\/api\/books\/([^/]+)$/);

  if (bookMatch) {
    const idOrSlug = decodeURIComponent(bookMatch[1]);
    const isNum = /^\d+$/.test(idOrSlug);

    if (method === 'GET') {
      const { data: book, error } = await supabase
        .from('books')
        .select('*, author:users!books_author_id_fkey(*)')
        .eq(
          isNum ? 'id' : 'slug',
          isNum ? Number(idOrSlug) : idOrSlug
        )
        .single();

      if (error || !book) return json({ error: 'Not found' }, 404);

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

      return json({
        book: mapBook(book),
        chapters: (chaps || []).map((c: any) => ({
          ...c,
          bookId: c.book_id,
          chapterNumber: c.chapter_number,
          wordCount: c.word_count
        })),
        reviews: revs || [],
      });
    }

    if (method === 'DELETE' && isNum) {
      await supabase
        .from('books')
        .delete()
        .eq('id', Number(idOrSlug));

      return json({ ok: true });
    }

    if (
      (method === 'PATCH' || method === 'PUT') &&
      isNum
    ) {
      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString()
      };

      if (body.status) {
        updates.status = body.status;

        if (body.status === 'published') {
          updates.published_at = new Date().toISOString();
        }
      }

      if (typeof body.rejectionFeedback === 'string') {
        updates.rejection_feedback = body.rejectionFeedback;
      }

      if (typeof body.isFeatured === 'boolean') {
        updates.is_featured = body.isFeatured;
      }

      if (body.title) updates.title = body.title;
      if (body.description) updates.description = body.description;

      const { data: updated } = await supabase
        .from('books')
        .update(updates)
        .eq('id', Number(idOrSlug))
        .select('*, author:users!books_author_id_fkey(*)')
        .single();

      return json({
        book: updated ? mapBook(updated) : null
      });
    }
  }

  if (path.startsWith('/api/admin')) {
    const [
      { data: allBooks },
      { data: allUsers },
      { data: allComps },
      { data: invites }
    ] = await Promise.all([
      supabase
        .from('books')
        .select('*, author:users!books_author_id_fkey(*)')
        .order('created_at', { ascending: false }),

      supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: false }),

      supabase
        .from('competitions')
        .select('*')
        .order('created_at', { ascending: false }),

      supabase
        .from('judge_invitations')
        .select('*')
        .order('created_at', { ascending: false }),
    ]);

    return json({
      books: (allBooks || []).map(mapBook),

      users: (allUsers || []).map((u: any) => ({
        ...u,
        displayName: u.display_name,
        avatarUrl: u.avatar_url
      })),

      competitions: allComps || [],
      invitations: invites || [],
      reports: [],
    });
  }

  if (path === '/api/authors' && method === 'GET') {
    const { data } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'writer');

    return json({
      authors: (data || []).map((u: any) => ({
        ...u,
        displayName: u.display_name,
        avatarUrl: u.avatar_url
      }))
    });
  }

  if (path === '/api/discussions' && method === 'GET') {
    const { data } = await supabase
      .from('discussions')
      .select('*, author:users!discussions_author_id_fkey(id, display_name, avatar_url)')
      .order('created_at', { ascending: false });

    return json({ discussions: data || [] });
  }

  if (path === '/api/competitions' && method === 'GET') {
    const { data } = await supabase
      .from('competitions')
      .select('*')
      .order('deadline', { ascending: true });

    return json({ competitions: data || [] });
  }

  if (path.startsWith('/api/reading-list')) {
    return json({
      items: [],
      readingList: []
    });
  }

  if (path.startsWith('/api/notifications')) {
    return json({
      notifications: [],
      unreadCount: 0
    });
  }

  return method === 'GET'
    ? json({})
    : json({ ok: true, ...body });
}
