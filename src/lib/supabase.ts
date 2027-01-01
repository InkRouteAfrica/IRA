import { createClient } from '@supabase/supabase-js';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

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
  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) return null;

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('uid', user.id)
    .maybeSingle();

  if (error) {
    console.error('Profile lookup failed:', error.message);
    return null;
  }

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

  const parts = cleaned.split(rx).filter(
    (p) => p.trim().length > 0
  );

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

  let body: any = {};

  if (typeof init.body === 'string') {
    try {
      body = JSON.parse(init.body);
    } catch {
      return json({ error: 'Invalid request body.' }, 400);
    }
  }

  // --------------------------------------------------
  // 1. USER PROFILE AND AUTHENTICATION
  // --------------------------------------------------

  if (
    [
      '/api/me',
      '/api/auth/sync',
      '/api/users/me',
      '/api/profile'
    ].includes(path)
  ) {
    const {
      data: { user },
      error: authError
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return json({ error: 'Not signed in.' }, 401);
    }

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

    let { data: profile, error: profileError } = await supabase
      .from('users')
      .select('*')
      .eq('uid', user.id)
      .maybeSingle();

    if (profileError) {
      return json({ error: profileError.message }, 500);
    }

    if (!profile) {
      const requestedRole = ['reader', 'writer'].includes(body.role)
        ? body.role
        : 'reader';

      const { data: created, error } = await supabase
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
              : requestedRole,
          onboarding_complete:
            isAdmin || !!invite || !!body.onboardingComplete,
          avatar_url: user.user_metadata?.avatar_url || null,
          email_verified: !!user.email_confirmed_at,
        })
        .select()
        .single();

      if (error) {
        return json({ error: error.message }, 500);
      }

      profile = created;
    } else {
      if (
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

        if (typeof body.bio === 'string') {
          updates.bio = body.bio;
        }

        if (typeof body.country === 'string') {
          updates.country = body.country;
        }

        const { data: updated, error } = await supabase
          .from('users')
          .update(updates)
          .eq('id', profile.id)
          .select()
          .single();

        if (error) {
          return json({ error: error.message }, 500);
        }

        if (updated) profile = updated;
      }

      if (isAdmin && profile.role !== 'admin') {
        const { data: promoted, error } = await supabase
          .from('users')
          .update({
            role: 'admin',
            onboarding_complete: true
          })
          .eq('id', profile.id)
          .select()
          .single();

        if (error) {
          return json({ error: error.message }, 500);
        }

        if (promoted) profile = promoted;
      }
    }

    const mapped = profile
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

    return json({
      user: mapped,
      profile: mapped
    });
  }

  // --------------------------------------------------
  // 2. PDF MANUSCRIPT EXTRACTION
  // --------------------------------------------------

  if (
    path === '/api/manuscripts/extract' &&
    method === 'POST'
  ) {
    if (!(init.body instanceof FormData)) {
      return json({ error: 'No PDF provided.' }, 400);
    }

    const file = init.body.get('file');

    if (!(file instanceof File)) {
      return json({ error: 'Invalid PDF file.' }, 400);
    }

    if (file.type !== 'application/pdf') {
      return json({ error: 'Please upload a PDF file.' }, 400);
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

  // --------------------------------------------------
  // 3. BOOK CATALOGUE
  // --------------------------------------------------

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
      .select(
        '*, author:users!books_author_id_fkey(id, display_name, avatar_url, country, bio, is_featured_author)'
      )
      .order('created_at', { ascending: false });

    if (mine) {
      const me = await getMe();

      if (!me) {
        return json({ books: [], items: [] }, 401);
      }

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

    if (error) {
      return json({ error: error.message }, 500);
    }

    const books = (data || []).map(mapBook);

    return json({
      books,
      items: books
    });
  }
  
  // --------------------------------------------------
  // 4. CREATE BOOK / SUBMIT MANUSCRIPT
  // --------------------------------------------------

  if (path === '/api/books' && method === 'POST') {
    const me = await getMe();

    if (!me) {
      return json({ error: 'Please sign in first.' }, 401);
    }

    if (me.status !== 'active') {
      return json({
        error: 'Your account must be active to submit a manuscript.'
      }, 403);
    }

    if (!['writer', 'admin'].includes(me.role)) {
      return json({
        error: 'You need a writer account to submit a manuscript.'
      }, 403);
    }

    if (
      typeof body.title !== 'string' ||
      !body.title.trim()
    ) {
      return json({
        error: 'A valid book title is required.'
      }, 400);
    }

    if (
      !Array.isArray(body.chapters) ||
      body.chapters.length === 0
    ) {
      return json({
        error: 'No chapters were found. Please upload a valid manuscript.'
      }, 400);
    }

    const invalidChapter = body.chapters.some(
      (chapter: any) =>
        !chapter ||
        typeof chapter !== 'object' ||
        typeof chapter.content !== 'string'
    );

    if (invalidChapter) {
      return json({
        error: 'One or more chapters contain invalid data.'
      }, 400);
    }

    const slugBase = body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    const slug = `${slugBase || 'untitled'}-${Date.now().toString(36)}`;

    const { data: createdBook, error } = await supabase.rpc(
      'submit_manuscript_atomic',
      {
        p_slug: slug,
        p_title: body.title.trim(),
        p_subtitle: body.subtitle || '',
        p_description: body.description || '',
        p_genre: body.genre || 'Literary Fiction',
        p_language: body.language || 'English',
        p_cover_url: body.coverUrl || null,
        p_cover_theme: body.coverTheme || 'walnut',
        p_manuscript_filename: body.manuscriptFilename || null,
        p_chapters: body.chapters.map((chapter: any, index: number) => ({
          chapterNumber: Number(chapter.chapterNumber) || index + 1,
          title: chapter.title || `Chapter ${index + 1}`,
          content: chapter.content
        }))
      }
    );

    if (error || !createdBook) {
      console.error('Manuscript submission failed:', error);

      return json({
        error: error?.message || 'Manuscript submission failed.'
      }, 400);
    }

    return json({
      book: mapBook(createdBook)
    }, 201);
  }

  // --------------------------------------------------
  // 5. INDIVIDUAL BOOK OPERATIONS
  // --------------------------------------------------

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

      if (error || !book) {
        return json({ error: 'Not found.' }, 404);
      }

      const { data: chaps, error: chapterError } = await supabase
        .from('chapters')
        .select('*')
        .eq('book_id', book.id)
        .order('chapter_number', { ascending: true });

      if (chapterError) {
        return json({ error: chapterError.message }, 500);
      }

      const { data: revs, error: reviewError } = await supabase
        .from('reviews')
        .select(
          '*, user:users!reviews_user_id_fkey(id, display_name, avatar_url)'
        )
        .eq('book_id', book.id)
        .order('created_at', { ascending: false });

      if (reviewError) {
        return json({ error: reviewError.message }, 500);
      }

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
      const me = await getMe();

      if (!me) {
        return json({ error: 'Please sign in first.' }, 401);
      }

      const { data: existing } = await supabase
        .from('books')
        .select('id, author_id')
        .eq('id', Number(idOrSlug))
        .maybeSingle();

      if (!existing) {
        return json({ error: 'Book not found.' }, 404);
      }

      if (
        existing.author_id !== me.id &&
        me.role !== 'admin'
      ) {
        return json({ error: 'You are not authorised to delete this book.' }, 403);
      }

      const { error } = await supabase
        .from('books')
        .delete()
        .eq('id', Number(idOrSlug));

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({ ok: true });
    }

    if (
      (method === 'PATCH' || method === 'PUT') &&
      isNum
    ) {
      const me = await getMe();

      if (!me) {
        return json({ error: 'Please sign in first.' }, 401);
      }

      const { data: existing, error: existingError } = await supabase
        .from('books')
        .select('*')
        .eq('id', Number(idOrSlug))
        .maybeSingle();

      if (existingError || !existing) {
        return json({ error: 'Book not found.' }, 404);
      }

      const moderationRequested =
        typeof body.status === 'string' ||
        typeof body.isFeatured === 'boolean' ||
        typeof body.rejectionFeedback === 'string';

      if (moderationRequested && me.role !== 'admin') {
        return json({
          error: 'Only administrators can moderate manuscripts.'
        }, 403);
      }

      if (
        !moderationRequested &&
        existing.author_id !== me.id &&
        me.role !== 'admin'
      ) {
        return json({
          error: 'You are not authorised to update this book.'
        }, 403);
      }

      const updates: Record<string, unknown> = {
        updated_at: new Date().toISOString()
      };

      if (body.status) {
        if (!['pending', 'published', 'rejected'].includes(body.status)) {
          return json({ error: 'Invalid manuscript status.' }, 400);
        }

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

      if (typeof body.title === 'string') {
        updates.title = body.title;
      }

      if (typeof body.description === 'string') {
        updates.description = body.description;
      }

      const { data: updated, error } = await supabase
        .from('books')
        .update(updates)
        .eq('id', Number(idOrSlug))
        .select('*, author:users!books_author_id_fkey(*)')
        .single();

      if (error || !updated) {
        return json({
          error: error?.message || 'Book update failed.'
        }, 500);
      }

      // Notify the author when a manuscript is published or rejected.
      if (
        updated &&
        (body.status === 'published' || body.status === 'rejected')
      ) {
        const isPublished = body.status === 'published';

        const { error: notificationError } = await supabase
          .from('notifications')
          .insert({
            user_id: updated.author_id,
            type: isPublished
              ? 'book_published'
              : 'book_rejected',
            title: isPublished
              ? 'Manuscript Published'
              : 'Manuscript Revision Requested',
            message: isPublished
              ? `"${updated.title}" has been approved and is now live in the InkRoute Africa catalog.`
              : `Feedback on "${updated.title}": ${body.rejectionFeedback || 'Please review editorial guidelines.'}`,
            link_view: 'writer',
            link_id: updated.id,
          });

        if (notificationError) {
          console.error(
            'Notification creation failed:',
            notificationError.message
          );
        }
      }

      return json({
        book: mapBook(updated)
      });
    }
  }

  // --------------------------------------------------
  // 6. ADMIN DASHBOARD AND ADMIN OPERATIONS
  // --------------------------------------------------

  if (path.startsWith('/api/admin')) {
    const me = await getMe();

    if (!me) {
      return json({ error: 'Please sign in first.' }, 401);
    }

    if (me.role !== 'admin') {
      return json({ error: 'Administrator access required.' }, 403);
    }

    // Create judge invitation.
    if (
      path === '/api/admin/invitations' &&
      method === 'POST'
    ) {
      if (!body.email || typeof body.email !== 'string') {
        return json({ error: 'A valid email address is required.' }, 400);
      }

      const { data: invitation, error } = await supabase
        .from('judge_invitations')
        .insert({
          email: body.email.trim().toLowerCase(),
          invited_by_id: me.id,
          competition_id: body.competitionId || null,
          note: body.note || '',
        })
        .select()
        .single();

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({ invitation }, 201);
    }

    // Create competition.
    if (
      path === '/api/admin/competitions' &&
      method === 'POST'
    ) {
      if (!body.title || typeof body.title !== 'string') {
        return json({ error: 'A competition title is required.' }, 400);
      }

      const { data: competition, error } = await supabase
        .from('competitions')
        .insert({
          title: body.title,
          description: body.description || '',
          eligibility:
            body.eligibility || 'Open to all African writers',
          category: body.category || 'General',
          prize_description: body.prizeDescription || '',
          deadline: body.deadline || null,
          status: 'open',
        })
        .select()
        .single();

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({ competition }, 201);
    }

    // Admin dashboard data.
    if (method === 'GET') {
      const [
        { data: allBooks, error: booksError },
        { data: allUsers, error: usersError },
        { data: allComps, error: competitionsError },
        { data: invites, error: invitationsError }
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

      const errors = [
        booksError,
        usersError,
        competitionsError,
        invitationsError
      ].filter(Boolean);

      if (errors.length > 0) {
        return json({
          error: errors.map((e: any) => e.message).join('; ')
        }, 500);
      }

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

    return json({ error: 'Unsupported admin operation.' }, 405);
  }

  // --------------------------------------------------
  // 7. AUTHORS
  // --------------------------------------------------

  if (path === '/api/authors' && method === 'GET') {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('role', 'writer');

    if (error) {
      return json({ error: error.message }, 500);
    }

    return json({
      authors: (data || []).map((u: any) => ({
        ...u,
        displayName: u.display_name,
        avatarUrl: u.avatar_url
      }))
    });
  }

  // --------------------------------------------------
  // 8. DISCUSSIONS
  // --------------------------------------------------

  if (path === '/api/discussions' && method === 'GET') {
    const { data, error } = await supabase
      .from('discussions')
      .select(
        '*, author:users!discussions_author_id_fkey(id, display_name, avatar_url)'
      )
      .order('created_at', { ascending: false });

    if (error) {
      return json({ error: error.message }, 500);
    }

    return json({
      discussions: data || []
    });
  }

  // --------------------------------------------------
  // 9. COMPETITIONS
  // --------------------------------------------------

  if (path === '/api/competitions' && method === 'GET') {
    const { data, error } = await supabase
      .from('competitions')
      .select('*')
      .order('deadline', { ascending: true });

    if (error) {
      return json({ error: error.message }, 500);
    }

    return json({
      competitions: data || []
    });
  }

  // --------------------------------------------------
  // 10. READING LIST
  // --------------------------------------------------

  if (path.startsWith('/api/reading-list')) {
    const me = await getMe();

    if (!me) {
      return json({
        error: 'Please sign in first.',
        items: [],
        readingList: []
      }, 401);
    }

    if (method === 'GET') {
      const { data, error } = await supabase
        .from('reading_list')
        .select(
          '*, book:books(*, author:users!books_author_id_fkey(id, display_name, avatar_url))'
        )
        .eq('user_id', me.id)
        .order('last_read_at', { ascending: false });

      if (error) {
        return json({ error: error.message }, 500);
      }

      const items = (data || []).map((item: any) => ({
        ...item,
        userId: item.user_id,
        bookId: item.book_id,
        currentChapterNumber: item.current_chapter_number,
        scrollPercent: item.scroll_percent,
        progressPercent: item.progress_percent,
        lastReadAt: item.last_read_at,
        book: item.book ? mapBook(item.book) : null
      }));

      return json({
        items,
        readingList: items
      });
    }

    if (
      method === 'POST' ||
      method === 'PUT' ||
      method === 'PATCH'
    ) {
      const bookId = Number(body.bookId);

      if (!Number.isInteger(bookId) || bookId <= 0) {
        return json({ error: 'A valid book ID is required.' }, 400);
      }

      const now = new Date().toISOString();

      const { data, error } = await supabase
        .from('reading_list')
        .upsert(
          {
            user_id: me.id,
            book_id: bookId,
            shelf: body.shelf || 'reading',
            current_chapter_number:
              body.currentChapterNumber ?? 1,
            scroll_percent: body.scrollPercent ?? 0,
            progress_percent: body.progressPercent ?? 0,
            last_read_at: now,
            updated_at: now,
          },
          {
            onConflict: 'user_id,book_id'
          }
        )
        .select()
        .single();

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({
        item: {
          ...data,
          userId: data.user_id,
          bookId: data.book_id,
          currentChapterNumber: data.current_chapter_number,
          scrollPercent: data.scroll_percent,
          progressPercent: data.progress_percent,
          lastReadAt: data.last_read_at
        }
      });
    }

    if (method === 'DELETE') {
      const pathBookId = path.match(
        /^\/api\/reading-list\/(\d+)$/
      )?.[1];

      const bookId = Number(
        url.searchParams.get('bookId') || pathBookId
      );

      if (!Number.isInteger(bookId) || bookId <= 0) {
        return json({ error: 'A valid book ID is required.' }, 400);
      }

      const { error } = await supabase
        .from('reading_list')
        .delete()
        .eq('user_id', me.id)
        .eq('book_id', bookId);

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({ ok: true });
    }

    return json({ error: 'Unsupported reading-list operation.' }, 405);
  }

  // --------------------------------------------------
  // 11. NOTIFICATIONS
  // --------------------------------------------------

  if (path.startsWith('/api/notifications')) {
    const me = await getMe();

    if (!me) {
      return json({
        notifications: [],
        unreadCount: 0
      }, 401);
    }

    if (method === 'GET') {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', me.id)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        return json({ error: error.message }, 500);
      }

      const notifications = (data || []).map((n: any) => ({
        ...n,
        userId: n.user_id,
        linkView: n.link_view,
        linkId: n.link_id,
        isRead: n.is_read,
        createdAt: n.created_at
      }));

      const unreadCount = notifications.filter(
        (n: any) => !n.isRead
      ).length;

      return json({
        notifications,
        unreadCount
      });
    }

    if (
      method === 'PATCH' ||
      method === 'POST'
    ) {
      const notificationId = path.match(
        /^\/api\/notifications\/(\d+)$/
      )?.[1];

      if (notificationId) {
        const { data, error } = await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', Number(notificationId))
          .eq('user_id', me.id)
          .select()
          .maybeSingle();

        if (error) {
          return json({ error: error.message }, 500);
        }

        return json({
          ok: true,
          notification: data
        });
      }

      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', me.id)
        .eq('is_read', false);

      if (error) {
        return json({ error: error.message }, 500);
      }

      return json({ ok: true });
    }

    return json({ error: 'Unsupported notification operation.' }, 405);
  }

  // --------------------------------------------------
  // 12. FALLBACK
  // --------------------------------------------------

  return method === 'GET'
    ? json({})
    : json({ ok: true, ...body });
}
