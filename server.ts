import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import compression from 'compression';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { and, desc, eq, ilike, inArray, or, sql, asc } from 'drizzle-orm';

import { db } from './src/db/index.ts';
import {
  bookmarks,
  books,
  chapters,
  competitionJudges,
  competitionSubmissions,
  competitions,
  discussionReplies,
  discussions,
  follows,
  highlights,
  judgeEvaluations,
  judgeInvitations,
  notifications,
  readingActivityLogs,
  readingList,
  reports,
  reviews,
  users,
} from './src/db/schema.ts';
import { optionalAuth, requireAuth, requireRoles, type AuthRequest } from './src/middleware/auth.ts';
import { apiCache } from './server/cache.ts';
import { countWords, processPdfManuscript } from './server/pdfProcessor.ts';
import { sendManuscriptDeletedEmail, type EmailDeliveryStatus } from './server/mailer.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(compression());
app.use(express.json({ limit: '5mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// PDF Upload Handler (strictly bounded memory storage)
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
    if (!ok) {
      cb(new Error('Only PDF manuscript files are accepted.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  if (trimmed.startsWith('data:image/jpg;base64,')) {
    return `data:image/jpeg;base64,${trimmed.slice('data:image/jpg;base64,'.length)}`;
  }
  if (trimmed.startsWith('data:image/png;base64,') || trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/webp;base64,')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return null;
  }
  return null;
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${base || 'manuscript'}-${rand}`;
}

async function createNotification(
  userId: number,
  type: string,
  title: string,
  message: string,
  linkView?: string,
  linkId?: number,
): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId,
      type,
      title,
      message,
      linkView: linkView ?? null,
      linkId: linkId ?? null,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}



function toSafeBook(row: {
  book: typeof books.$inferSelect;
  authorName: string;
  authorCountry: string;
  chapterCount?: number;
}) {
  return {
    id: row.book.id,
    slug: row.book.slug,
    title: row.book.title,
    subtitle: row.book.subtitle,
    description: row.book.description,
    authorId: row.book.authorId,
    authorName: row.authorName,
    authorCountry: row.authorCountry,
    genre: row.book.genre,
    language: row.book.language,
    coverUrl: row.book.coverUrl,
    coverTheme: row.book.coverTheme,
    status: row.book.status,
    rejectionFeedback: row.book.rejectionFeedback,
    isFeatured: row.book.isFeatured,
    monetizationTier: row.book.monetizationTier,
    priceCents: row.book.priceCents,
    royaltyPercent: row.book.royaltyPercent,
    sponsorName: row.book.sponsorName,
    wordCount: row.book.wordCount,
    readCount: row.book.readCount,
    ratingAvg: Number(row.book.ratingAvg || 0),
    ratingCount: row.book.ratingCount,
    publishedAt: row.book.publishedAt?.toISOString() ?? null,
    createdAt: row.book.createdAt.toISOString(),
    chapterCount: row.chapterCount,
  };
}

// ============================================================
// HEALTH & INITIALIZATION
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'inkroute-africa' });
});



// ============================================================
// AUTH / CURRENT USER PROFILE
// ============================================================
app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const [{ count: unreadCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));

    const followRows = await db
      .select({ followingId: follows.followingId })
      .from(follows)
      .where(eq(follows.followerId, user.id));

    res.json({
      user: {
        ...user,
        createdAt: user.createdAt.toISOString(),
        unreadNotifications: unreadCount,
        followingIds: followRows.map((f) => f.followingId),
      },
    });
  } catch (err) {
    console.error('GET /api/me failed:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  bio: z.string().max(1200).optional(),
  country: z.string().max(80).optional(),
  avatarUrl: z.string().max(2_000_000).nullable().optional(),
  genres: z.array(z.string().max(40)).max(6).optional(),
  socialLinks: z.record(z.string(), z.string().max(200)).optional(),
  role: z.enum(['reader', 'writer']).optional(),
  onboardingComplete: z.boolean().optional(),
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile details.', details: parsed.error.flatten() });
    return;
  }
  try {
    const user = req.dbUser!;
    const data = parsed.data;
    const updateValues: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (data.displayName !== undefined) updateValues.displayName = data.displayName.trim();
    if (data.bio !== undefined) updateValues.bio = data.bio.trim();
    if (data.country !== undefined) updateValues.country = data.country.trim();
    if (data.genres !== undefined) updateValues.genres = data.genres;
    if (data.socialLinks !== undefined) updateValues.socialLinks = data.socialLinks;
    if (data.onboardingComplete !== undefined) updateValues.onboardingComplete = data.onboardingComplete;
    if (data.avatarUrl !== undefined) updateValues.avatarUrl = sanitizeUrl(data.avatarUrl);
    // Allow readers/writers to switch between reader and writer; never allow self-elevation to judge or admin
    if (data.role && (user.role === 'reader' || user.role === 'writer')) {
      updateValues.role = data.role;
    }

    const [updated] = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, user.id))
      .returning();

    apiCache.invalidatePrefix('authors:');
    res.json({ user: { ...updated, createdAt: updated.createdAt.toISOString() } });
  } catch (err) {
    console.error('PATCH /api/me failed:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ============================================================
// CATALOG & BOOKS
// ============================================================
app.get('/api/books', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const genre = typeof req.query.genre === 'string' ? req.query.genre.trim() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'popular';
    const featured = req.query.featured === 'true';
    const authorId = req.query.authorId ? Number(req.query.authorId) : null;
    const mine = req.query.mine === 'true';

    if (mine) {
      if (!req.dbUser) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }
      const rows = await db
        .select({
          book: books,
          authorName: users.displayName,
          authorCountry: users.country,
          chapterCount: sql<number>`(SELECT count(*)::int FROM chapters WHERE chapters.book_id = ${books.id})`,
        })
        .from(books)
        .innerJoin(users, eq(books.authorId, users.id))
        .where(eq(books.authorId, req.dbUser.id))
        .orderBy(desc(books.updatedAt));

      res.json({ books: rows.map(toSafeBook) });
      return;
    }

    const cacheKey = `books:${q}:${genre}:${sort}:${featured}:${authorId ?? ''}`;
    const cached = apiCache.get<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const conditions = [eq(books.status, 'published')];
    if (genre && genre !== 'All') {
      conditions.push(eq(books.genre, genre));
    }
    if (featured) {
      conditions.push(eq(books.isFeatured, true));
    }
    if (authorId && Number.isInteger(authorId)) {
      conditions.push(eq(books.authorId, authorId));
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(books.title, pattern),
          ilike(books.description, pattern),
          ilike(books.genre, pattern),
          ilike(users.displayName, pattern),
        )!,
      );
    }

    let orderClause = desc(books.readCount);
    if (sort === 'newest') orderClause = desc(books.publishedAt);
    else if (sort === 'rated') orderClause = desc(books.ratingAvg);
    else if (sort === 'title') orderClause = asc(books.title);

    const rows = await db
      .select({
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
        chapterCount: sql<number>`(SELECT count(*)::int FROM chapters WHERE chapters.book_id = ${books.id})`,
      })
      .from(books)
      .innerJoin(users, eq(books.authorId, users.id))
      .where(and(...conditions))
      .orderBy(orderClause);

    const payload = { books: rows.map(toSafeBook) };
    apiCache.set(cacheKey, payload, 20_000);
    res.json(payload);
  } catch (err) {
    console.error('GET /api/books failed:', err);
    res.status(500).json({ error: 'Unable to load catalog.' });
  }
});

app.get('/api/books/:id', optionalAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  try {
    const rows = await db
      .select({
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
        authorBio: users.bio,
        authorAvatar: users.avatarUrl,
      })
      .from(books)
      .innerJoin(users, eq(books.authorId, users.id))
      .where(eq(books.id, bookId))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    const item = rows[0];
    if (item.book.status !== 'published') {
      const uid = req.dbUser?.id;
      const role = req.dbUser?.role;
      const isAllowed = uid === item.book.authorId || role === 'admin' || role === 'judge';
      if (!isAllowed) {
        res.status(403).json({ error: 'This manuscript is not publicly available.' });
        return;
      }
    }

    const chapterRows = await db
      .select({
        id: chapters.id,
        chapterNumber: chapters.chapterNumber,
        title: chapters.title,
        wordCount: chapters.wordCount,
      })
      .from(chapters)
      .where(eq(chapters.bookId, bookId))
      .orderBy(asc(chapters.chapterNumber));

    const reviewRows = await db
      .select({
        id: reviews.id,
        bookId: reviews.bookId,
        userId: reviews.userId,
        userName: users.displayName,
        rating: reviews.rating,
        body: reviews.body,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .innerJoin(users, eq(reviews.userId, users.id))
      .where(eq(reviews.bookId, bookId))
      .orderBy(desc(reviews.createdAt));

    let progress = null;
    if (req.dbUser) {
      const [p] = await db
        .select()
        .from(readingList)
        .where(and(eq(readingList.userId, req.dbUser.id), eq(readingList.bookId, bookId)))
        .limit(1);
      progress = p ?? null;
    }

    res.json({
      book: toSafeBook({
        book: item.book,
        authorName: item.authorName,
        authorCountry: item.authorCountry,
        chapterCount: chapterRows.length,
      }),
      author: {
        id: item.book.authorId,
        displayName: item.authorName,
        country: item.authorCountry,
        bio: item.authorBio,
        avatarUrl: item.authorAvatar,
      },
      chapters: chapterRows,
      reviews: reviewRows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      progress,
    });
  } catch (err) {
    console.error('GET /api/books/:id failed:', err);
    res.status(500).json({ error: 'Unable to load book details.' });
  }
});

app.get('/api/books/:id/chapters', optionalAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    if (book.status !== 'published') {
      const isAllowed =
        req.dbUser &&
        (req.dbUser.id === book.authorId || req.dbUser.role === 'admin' || req.dbUser.role === 'judge');
      if (!isAllowed) {
        res.status(403).json({ error: 'Manuscript access restricted.' });
        return;
      }
    }

    const chapterRows = await db
      .select()
      .from(chapters)
      .where(eq(chapters.bookId, bookId))
      .orderBy(asc(chapters.chapterNumber));

    // Record read view for published books
    if (book.status === 'published') {
      const today = new Date().toISOString().slice(0, 10);
      await db
        .update(books)
        .set({ readCount: sql`${books.readCount} + 1` })
        .where(eq(books.id, bookId));
      await db.insert(readingActivityLogs).values({
        userId: req.dbUser?.id ?? null,
        bookId,
        chapterNumber: 1,
        minutesRead: 8,
        activityDate: today,
      });
    }

    let userBookmarks: (typeof bookmarks.$inferSelect)[] = [];
    let userHighlights: (typeof highlights.$inferSelect)[] = [];
    let userProgress: typeof readingList.$inferSelect | null = null;

    if (req.dbUser) {
      userBookmarks = await db
        .select()
        .from(bookmarks)
        .where(and(eq(bookmarks.userId, req.dbUser.id), eq(bookmarks.bookId, bookId)))
        .orderBy(asc(bookmarks.chapterNumber));
      userHighlights = await db
        .select()
        .from(highlights)
        .where(and(eq(highlights.userId, req.dbUser.id), eq(highlights.bookId, bookId)))
        .orderBy(desc(highlights.createdAt));
      const [p] = await db
        .select()
        .from(readingList)
        .where(and(eq(readingList.userId, req.dbUser.id), eq(readingList.bookId, bookId)))
        .limit(1);
      userProgress = p ?? null;
    }

    res.json({
      book: {
        id: book.id,
        title: book.title,
        subtitle: book.subtitle,
        genre: book.genre,
        language: book.language,
        wordCount: book.wordCount,
        authorId: book.authorId,
      },
      chapters: chapterRows,
      bookmarks: userBookmarks,
      highlights: userHighlights,
      progress: userProgress,
    });
  } catch (err) {
    console.error('GET /api/books/:id/chapters failed:', err);
    res.status(500).json({ error: 'Unable to load reading room.' });
  }
});

// ============================================================
// PDF MANUSCRIPT EXTRACTION & PUBLISHING
// ============================================================
app.post('/api/manuscripts/extract', requireAuth, requireRoles('writer', 'admin'), (req: AuthRequest, res: Response) => {
  pdfUpload.single('file')(req, res, async (uploadErr: unknown) => {
    if (uploadErr) {
      const message = uploadErr instanceof Error ? uploadErr.message : 'PDF upload failed.';
      res.status(400).json({ error: message });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Please select a PDF manuscript file to process.' });
      return;
    }
    try {
      const result = await processPdfManuscript(req.file.buffer);
      res.json({
        filename: path.basename(req.file.originalname),
        ...result,
      });
    } catch (err) {
      console.error('PDF extraction error:', err);
      const message =
        err instanceof Error ? err.message : 'Could not extract readable text from this PDF.';
      res.status(422).json({ error: message });
    }
  });
});

const chapterInputSchema = z.object({
  chapterNumber: z.number().int().positive(),
  title: z.string().min(1).max(160),
  content: z.string().min(1).max(200_000),
});

const createBookSchema = z.object({
  title: z.string().min(2).max(160),
  subtitle: z.string().max(200).optional().default(''),
  description: z.string().min(10).max(2000),
  genre: z.string().min(2).max(60),
  language: z.string().min(2).max(40).optional().default('English'),
  coverUrl: z.string().max(2_500_000).nullable().optional(),
  coverTheme: z.string().max(30).optional().default('walnut'),
  manuscriptFilename: z.string().max(180).nullable().optional(),
  chapters: z.array(chapterInputSchema).min(1).max(200),
  publishImmediately: z.boolean().optional(),
});

app.post('/api/books', requireAuth, requireRoles('writer', 'admin'), async (req: AuthRequest, res) => {
  const parsed = createBookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required book and chapter fields.' });
    return;
  }
  try {
    const data = parsed.data;
    const rawCover = typeof data.coverUrl === 'string' ? data.coverUrl.trim() : '';
    const sanitizedCover = sanitizeUrl(data.coverUrl);
    if (rawCover && !sanitizedCover) {
      res.status(400).json({ error: 'Cover must be a valid HTTP/HTTPS image URL or a PNG, JPEG, or WebP upload.' });
      return;
    }
    const totalWords = data.chapters.reduce((sum, ch) => sum + countWords(ch.content), 0);
    const shouldPublish = req.dbUser!.role === 'admin' && data.publishImmediately === true;
    const [inserted] = await db
      .insert(books)
      .values({
        slug: slugify(data.title),
        title: data.title.trim(),
        subtitle: data.subtitle.trim(),
        description: data.description.trim(),
        authorId: req.dbUser!.id,
        genre: data.genre.trim(),
        language: data.language.trim(),
        coverUrl: sanitizedCover,
        coverTheme: data.coverTheme,
        manuscriptFilename: data.manuscriptFilename ?? null,
        status: shouldPublish ? 'published' : 'pending',
        publishedAt: shouldPublish ? new Date() : null,
        wordCount: totalWords,
      })
      .returning();

    await db.insert(chapters).values(
      data.chapters.map((ch, idx) => ({
        bookId: inserted.id,
        chapterNumber: idx + 1,
        title: ch.title.trim(),
        content: ch.content.trim(),
        wordCount: countWords(ch.content),
      })),
    );

    // Notify admins of pending submission
    if (!shouldPublish) {
      const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      for (const admin of admins) {
        await createNotification(
          admin.id,
          'submission',
          'New Manuscript Submission',
          `"${inserted.title}" by ${req.dbUser!.displayName} is awaiting editorial review.`,
          'admin',
          inserted.id,
        );
      }
    }

    apiCache.invalidatePrefix('books:');
    res.status(201).json({ book: inserted });
  } catch (err) {
    console.error('POST /api/books failed:', err);
    res.status(500).json({ error: 'Unable to submit manuscript.' });
  }
});

const updateBookSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  subtitle: z.string().max(200).optional(),
  description: z.string().min(10).max(2000).optional(),
  genre: z.string().min(2).max(60).optional(),
  language: z.string().min(2).max(40).optional(),
  coverUrl: z.string().max(2_500_000).nullable().optional(),
  coverTheme: z.string().max(30).optional(),
  chapters: z.array(chapterInputSchema).min(1).max(200).optional(),
  resubmit: z.boolean().optional(),
});

app.patch('/api/books/:id', requireAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const parsed = updateBookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload.' });
    return;
  }
  try {
    const [existing] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    const isOwner = existing.authorId === req.dbUser!.id;
    const isAdmin = req.dbUser!.role === 'admin';
    if (!isOwner && !isAdmin) {
      res.status(403).json({ error: 'You cannot edit this publication.' });
      return;
    }

    const d = parsed.data;
    const updateData: Partial<typeof books.$inferInsert> = { updatedAt: new Date() };
    if (d.title !== undefined) updateData.title = d.title.trim();
    if (d.subtitle !== undefined) updateData.subtitle = d.subtitle.trim();
    if (d.description !== undefined) updateData.description = d.description.trim();
    if (d.genre !== undefined) updateData.genre = d.genre.trim();
    if (d.language !== undefined) updateData.language = d.language.trim();
    if (d.coverTheme !== undefined) updateData.coverTheme = d.coverTheme;
    if (d.coverUrl !== undefined) {
      const rawCover = typeof d.coverUrl === 'string' ? d.coverUrl.trim() : '';
      const sanitizedCover = sanitizeUrl(d.coverUrl);
      if (rawCover && !sanitizedCover) {
        res.status(400).json({ error: 'Cover must be a valid HTTP/HTTPS image URL or a PNG, JPEG, or WebP upload.' });
        return;
      }
      updateData.coverUrl = sanitizedCover;
    }
    if (d.resubmit && (existing.status === 'rejected' || existing.status === 'withdrawn')) {
      updateData.status = 'pending';
      updateData.rejectionFeedback = null;
    }

    if (d.chapters) {
      await db.delete(chapters).where(eq(chapters.bookId, bookId));
      await db.insert(chapters).values(
        d.chapters.map((ch, idx) => ({
          bookId,
          chapterNumber: idx + 1,
          title: ch.title.trim(),
          content: ch.content.trim(),
          wordCount: countWords(ch.content),
        })),
      );
      updateData.wordCount = d.chapters.reduce((sum, ch) => sum + countWords(ch.content), 0);
    }

    const [updated] = await db.update(books).set(updateData).where(eq(books.id, bookId)).returning();
    apiCache.invalidatePrefix('books:');
    res.json({ book: updated });
  } catch (err) {
    console.error('PATCH /api/books/:id failed:', err);
    res.status(500).json({ error: 'Unable to update publication.' });
  }
});

app.post('/api/books/:id/withdraw', requireAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  try {
    const [existing] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    if (existing.authorId !== req.dbUser!.id && req.dbUser!.role !== 'admin') {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const [updated] = await db
      .update(books)
      .set({ status: 'withdrawn', updatedAt: new Date() })
      .where(eq(books.id, bookId))
      .returning();
    apiCache.invalidatePrefix('books:');
    res.json({ book: updated });
  } catch (err) {
    console.error('Withdraw book failed:', err);
    res.status(500).json({ error: 'Unable to withdraw submission.' });
  }
});

const deleteBookBodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

app.delete('/api/books/:id', requireAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  const bodyParsed = deleteBookBodySchema.safeParse(req.body ?? {});
  const reason = bodyParsed.success ? bodyParsed.data.reason?.trim() || '' : '';

  try {
    const [existing] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }
    const isAdmin = req.dbUser!.role === 'admin';
    const isOwner = existing.authorId === req.dbUser!.id;
    if (!isAdmin && !isOwner) {
      res.status(403).json({ error: 'You do not have permission to delete this book.' });
      return;
    }

    const [author] = await db
      .select({ id: users.id, email: users.email, displayName: users.displayName })
      .from(users)
      .where(eq(users.id, existing.authorId))
      .limit(1);

    await db.delete(books).where(eq(books.id, bookId));

    let emailStatus: EmailDeliveryStatus | 'not_needed' = 'not_needed';

    if (isAdmin && !isOwner) {
      const reasonSuffix = reason ? ` Reason: ${reason}` : '';
      await createNotification(
        existing.authorId,
        'submission',
        'Manuscript Deleted',
        `Your manuscript "${existing.title}" has been permanently deleted by an administrator.${reasonSuffix}`,
        'writer',
      );
      if (author?.email) {
        const result = await sendManuscriptDeletedEmail({
          to: author.email,
          recipientName: author.displayName,
          bookTitle: existing.title,
          authorName: author.displayName,
          actor: 'admin',
          reason,
        });
        emailStatus = result.status;
      }
    } else if (isOwner && !isAdmin) {
      const admins = await db
        .select({ id: users.id, email: users.email, displayName: users.displayName })
        .from(users)
        .where(eq(users.role, 'admin'));

      const authorName = author?.displayName || req.dbUser!.displayName;
      let anySent = false;
      let anyFailed = false;

      for (const admin of admins) {
        await createNotification(
          admin.id,
          'submission',
          'Manuscript Deleted by Author',
          `"${existing.title}" by ${authorName} has been deleted by the writer.`,
          'admin',
        );
        if (admin.email) {
          const result = await sendManuscriptDeletedEmail({
            to: admin.email,
            recipientName: admin.displayName,
            bookTitle: existing.title,
            authorName,
            actor: 'writer',
          });
          if (result.status === 'sent') anySent = true;
          else if (result.status === 'failed') anyFailed = true;
        }
      }

      if (admins.length > 0) {
        emailStatus = anySent ? 'sent' : anyFailed ? 'failed' : 'not_configured';
      }
    }

    apiCache.invalidatePrefix('books:');
    apiCache.invalidatePrefix('authors:');
    res.json({ deleted: true, emailStatus });
  } catch (err) {
    console.error('Delete book failed:', err);
    res.status(500).json({ error: 'Unable to remove book.' });
  }
});

// ============================================================
// AUTHORS & FOLLOWS
// ============================================================
app.get('/api/authors', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const cacheKey = 'authors:list';
    let rows = apiCache.get<Array<Record<string, unknown>>>(cacheKey);

    if (!rows) {
      const dbRows = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          country: users.country,
          bio: users.bio,
          avatarUrl: users.avatarUrl,
          genres: users.genres,
          achievements: users.achievements,
          awards: users.awards,
          socialLinks: users.socialLinks,
          isFeaturedAuthor: users.isFeaturedAuthor,
          bookCount: sql<number>`(SELECT count(*)::int FROM books WHERE books.author_id = ${users.id} AND books.status = 'published')`,
          followerCount: sql<number>`(SELECT count(*)::int FROM follows WHERE follows.following_id = ${users.id})`,
        })
        .from(users)
        .where(
          and(
            eq(users.status, 'active'),
            or(eq(users.role, 'writer'), eq(users.isFeaturedAuthor, true)),
          ),
        )
        .orderBy(desc(users.isFeaturedAuthor), asc(users.displayName));

      rows = dbRows;
      apiCache.set(cacheKey, rows, 30_000);
    }

    let followingSet = new Set<number>();
    if (req.dbUser) {
      const f = await db
        .select({ followingId: follows.followingId })
        .from(follows)
        .where(eq(follows.followerId, req.dbUser.id));
      followingSet = new Set(f.map((x) => x.followingId));
    }

    res.json({
      authors: rows.map((a) => ({ ...a, isFollowing: followingSet.has(Number(a.id)) })),
    });
  } catch (err) {
    console.error('GET /api/authors failed:', err);
    res.status(500).json({ error: 'Unable to load authors.' });
  }
});

app.get('/api/authors/:id', optionalAuth, async (req: AuthRequest, res) => {
  const authorId = Number(req.params.id);
  if (!Number.isInteger(authorId) || authorId <= 0) {
    res.status(400).json({ error: 'Invalid author ID.' });
    return;
  }
  try {
    const [author] = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        country: users.country,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        genres: users.genres,
        achievements: users.achievements,
        awards: users.awards,
        socialLinks: users.socialLinks,
        isFeaturedAuthor: users.isFeaturedAuthor,
      })
      .from(users)
      .where(eq(users.id, authorId))
      .limit(1);

    if (!author) {
      res.status(404).json({ error: 'Author not found.' });
      return;
    }

    const authorBooks = await db
      .select({
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
      })
      .from(books)
      .innerJoin(users, eq(books.authorId, users.id))
      .where(and(eq(books.authorId, authorId), eq(books.status, 'published')))
      .orderBy(desc(books.publishedAt));

    const [{ count: followerCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(follows)
      .where(eq(follows.followingId, authorId));

    let isFollowing = false;
    if (req.dbUser) {
      const [f] = await db
        .select()
        .from(follows)
        .where(and(eq(follows.followerId, req.dbUser.id), eq(follows.followingId, authorId)))
        .limit(1);
      isFollowing = Boolean(f);
    }

    const bookIds = authorBooks.map((b) => b.book.id);
    let recentReviews: Array<Record<string, unknown>> = [];
    if (bookIds.length > 0) {
      const rRows = await db
        .select({
          id: reviews.id,
          bookId: reviews.bookId,
          userId: reviews.userId,
          userName: users.displayName,
          rating: reviews.rating,
          body: reviews.body,
          createdAt: reviews.createdAt,
        })
        .from(reviews)
        .innerJoin(users, eq(reviews.userId, users.id))
        .where(inArray(reviews.bookId, bookIds))
        .orderBy(desc(reviews.createdAt))
        .limit(8);
      recentReviews = rRows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    }

    res.json({
      author: {
        ...author,
        bookCount: authorBooks.length,
        followerCount,
        isFollowing,
        books: authorBooks.map(toSafeBook),
        recentReviews,
      },
    });
  } catch (err) {
    console.error('GET /api/authors/:id failed:', err);
    res.status(500).json({ error: 'Unable to load author profile.' });
  }
});

app.post('/api/authors/:id/follow', requireAuth, async (req: AuthRequest, res) => {
  const authorId = Number(req.params.id);
  if (!Number.isInteger(authorId) || authorId <= 0 || authorId === req.dbUser!.id) {
    res.status(400).json({ error: 'Invalid follow target.' });
    return;
  }
  try {
    const [existing] = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followerId, req.dbUser!.id), eq(follows.followingId, authorId)))
      .limit(1);

    if (existing) {
      await db.delete(follows).where(eq(follows.id, existing.id));
      apiCache.invalidatePrefix('authors:');
      res.json({ following: false });
      return;
    }

    await db.insert(follows).values({ followerId: req.dbUser!.id, followingId: authorId });
    await createNotification(
      authorId,
      'follow',
      'New Follower',
      `${req.dbUser!.displayName} started following your work.`,
      'author',
      authorId,
    );
    apiCache.invalidatePrefix('authors:');
    res.json({ following: true });
  } catch (err) {
    console.error('Follow toggle failed:', err);
    res.status(500).json({ error: 'Could not update follow status.' });
  }
});

// ============================================================
// PERSONAL LIBRARY, READING PROGRESS, BOOKMARKS, HIGHLIGHTS
// ============================================================
app.get('/api/library', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const listRows = await db
      .select({
        progress: readingList,
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
      })
      .from(readingList)
      .innerJoin(books, eq(readingList.bookId, books.id))
      .innerJoin(users, eq(books.authorId, users.id))
      .where(eq(readingList.userId, userId))
      .orderBy(desc(readingList.lastReadAt));

    const userBookmarks = await db
      .select({
        id: bookmarks.id,
        bookId: bookmarks.bookId,
        chapterNumber: bookmarks.chapterNumber,
        chapterTitle: bookmarks.chapterTitle,
        label: bookmarks.label,
        positionPercent: bookmarks.positionPercent,
        createdAt: bookmarks.createdAt,
        bookTitle: books.title,
      })
      .from(bookmarks)
      .innerJoin(books, eq(bookmarks.bookId, books.id))
      .where(eq(bookmarks.userId, userId))
      .orderBy(desc(bookmarks.createdAt));

    const userHighlights = await db
      .select({
        id: highlights.id,
        bookId: highlights.bookId,
        chapterNumber: highlights.chapterNumber,
        selectedText: highlights.selectedText,
        note: highlights.note,
        color: highlights.color,
        createdAt: highlights.createdAt,
        bookTitle: books.title,
      })
      .from(highlights)
      .innerJoin(books, eq(highlights.bookId, books.id))
      .where(eq(highlights.userId, userId))
      .orderBy(desc(highlights.createdAt));

    const favAuthors = await db
      .select({
        id: users.id,
        displayName: users.displayName,
        country: users.country,
        bio: users.bio,
        avatarUrl: users.avatarUrl,
        genres: users.genres,
        isFeaturedAuthor: users.isFeaturedAuthor,
        bookCount: sql<number>`(SELECT count(*)::int FROM books WHERE books.author_id = ${users.id} AND books.status = 'published')`,
        followerCount: sql<number>`(SELECT count(*)::int FROM follows WHERE follows.following_id = ${users.id})`,
      })
      .from(follows)
      .innerJoin(users, eq(follows.followingId, users.id))
      .where(eq(follows.followerId, userId));

    const existingBookIds = new Set(listRows.map((r) => r.book.id));
    const recRows = await db
      .select({
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
      })
      .from(books)
      .innerJoin(users, eq(books.authorId, users.id))
      .where(eq(books.status, 'published'))
      .orderBy(desc(books.ratingAvg), desc(books.readCount))
      .limit(12);

    const recommendations = recRows
      .filter((r) => !existingBookIds.has(r.book.id))
      .slice(0, 4)
      .map(toSafeBook);

    res.json({
      items: listRows.map((r) => ({
        ...r.progress,
        lastReadAt: r.progress.lastReadAt.toISOString(),
        book: toSafeBook({
          book: r.book,
          authorName: r.authorName,
          authorCountry: r.authorCountry,
        }),
      })),
      bookmarks: userBookmarks.map((b) => ({ ...b, createdAt: b.createdAt.toISOString() })),
      highlights: userHighlights.map((h) => ({ ...h, createdAt: h.createdAt.toISOString() })),
      favouriteAuthors: favAuthors.map((a) => ({ ...a, isFollowing: true })),
      recommendations,
    });
  } catch (err) {
    console.error('GET /api/library failed:', err);
    res.status(500).json({ error: 'Unable to load personal library.' });
  }
});

const readingListSchema = z.object({
  bookId: z.number().int().positive(),
  shelf: z.enum(['saved', 'reading', 'completed']).optional(),
  currentChapterNumber: z.number().int().positive().optional(),
  scrollPercent: z.number().min(0).max(100).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
});

app.put('/api/reading-list', requireAuth, async (req: AuthRequest, res) => {
  const parsed = readingListSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reading progress data.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const d = parsed.data;
    const [existing] = await db
      .select()
      .from(readingList)
      .where(and(eq(readingList.userId, userId), eq(readingList.bookId, d.bookId)))
      .limit(1);

    const nextShelf = d.progressPercent === 100 ? 'completed' : (d.shelf ?? existing?.shelf ?? 'reading');

    const [saved] = await db
      .insert(readingList)
      .values({
        userId,
        bookId: d.bookId,
        shelf: nextShelf,
        currentChapterNumber: d.currentChapterNumber ?? 1,
        scrollPercent: d.scrollPercent ?? 0,
        progressPercent: d.progressPercent ?? 0,
        lastReadAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [readingList.userId, readingList.bookId],
        set: {
          shelf: d.shelf ?? nextShelf,
          currentChapterNumber: d.currentChapterNumber ?? existing?.currentChapterNumber ?? 1,
          scrollPercent: d.scrollPercent ?? existing?.scrollPercent ?? 0,
          progressPercent: d.progressPercent ?? existing?.progressPercent ?? 0,
          lastReadAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ item: saved });
  } catch (err) {
    console.error('PUT /api/reading-list failed:', err);
    res.status(500).json({ error: 'Could not save reading progress.' });
  }
});

app.delete('/api/reading-list/:bookId', requireAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.bookId);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    res.status(400).json({ error: 'Invalid book ID.' });
    return;
  }
  try {
    await db
      .delete(readingList)
      .where(and(eq(readingList.userId, req.dbUser!.id), eq(readingList.bookId, bookId)));
    res.json({ removed: true });
  } catch (err) {
    console.error('DELETE /api/reading-list failed:', err);
    res.status(500).json({ error: 'Could not remove book from library.' });
  }
});

const bookmarkSchema = z.object({
  bookId: z.number().int().positive(),
  chapterNumber: z.number().int().positive(),
  chapterTitle: z.string().min(1).max(160),
  label: z.string().max(160).optional().default(''),
  positionPercent: z.number().int().min(0).max(100).optional().default(0),
});

app.post('/api/bookmarks', requireAuth, async (req: AuthRequest, res) => {
  const parsed = bookmarkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bookmark details.' });
    return;
  }
  try {
    const [created] = await db
      .insert(bookmarks)
      .values({ ...parsed.data, userId: req.dbUser!.id })
      .returning();
    res.status(201).json({ bookmark: created });
  } catch (err) {
    console.error('POST /api/bookmarks failed:', err);
    res.status(500).json({ error: 'Could not save bookmark.' });
  }
});

app.delete('/api/bookmarks/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .delete(bookmarks)
      .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, req.dbUser!.id)));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/bookmarks failed:', err);
    res.status(500).json({ error: 'Could not delete bookmark.' });
  }
});

const highlightSchema = z.object({
  bookId: z.number().int().positive(),
  chapterNumber: z.number().int().positive(),
  selectedText: z.string().min(1).max(1200),
  note: z.string().max(1000).optional().default(''),
  color: z.enum(['gold', 'walnut', 'sand']).optional().default('gold'),
});

app.post('/api/highlights', requireAuth, async (req: AuthRequest, res) => {
  const parsed = highlightSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid highlight details.' });
    return;
  }
  try {
    const [created] = await db
      .insert(highlights)
      .values({ ...parsed.data, userId: req.dbUser!.id })
      .returning();
    res.status(201).json({ highlight: created });
  } catch (err) {
    console.error('POST /api/highlights failed:', err);
    res.status(500).json({ error: 'Could not save highlight.' });
  }
});

app.delete('/api/highlights/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .delete(highlights)
      .where(and(eq(highlights.id, id), eq(highlights.userId, req.dbUser!.id)));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/highlights failed:', err);
    res.status(500).json({ error: 'Could not delete highlight.' });
  }
});

// ============================================================
// REVIEWS
// ============================================================
const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().min(4).max(2000),
});

app.post('/api/books/:id/reviews', requireAuth, async (req: AuthRequest, res) => {
  const bookId = Number(req.params.id);
  const parsed = reviewSchema.safeParse(req.body);
  if (!Number.isInteger(bookId) || bookId <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Please provide a rating (1–5) and a brief review.' });
    return;
  }
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book || book.status !== 'published') {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }

    await db
      .insert(reviews)
      .values({
        bookId,
        userId: req.dbUser!.id,
        rating: parsed.data.rating,
        body: parsed.data.body.trim(),
      })
      .onConflictDoUpdate({
        target: [reviews.bookId, reviews.userId],
        set: {
          rating: parsed.data.rating,
          body: parsed.data.body.trim(),
          updatedAt: new Date(),
        },
      });

    const [stats] = await db
      .select({
        avg: sql<number>`coalesce(round(avg(${reviews.rating})::numeric, 1), 0)::float`,
        count: sql<number>`count(*)::int`,
      })
      .from(reviews)
      .where(eq(reviews.bookId, bookId));

    await db
      .update(books)
      .set({ ratingAvg: stats.avg, ratingCount: stats.count })
      .where(eq(books.id, bookId));

    if (book.authorId !== req.dbUser!.id) {
      await createNotification(
        book.authorId,
        'review',
        'New Reader Review',
        `${req.dbUser!.displayName} rated "${book.title}" ${parsed.data.rating}/5.`,
        'book',
        book.id,
      );
    }

    apiCache.invalidatePrefix('books:');
    res.json({ ratingAvg: stats.avg, ratingCount: stats.count });
  } catch (err) {
    console.error('POST review failed:', err);
    res.status(500).json({ error: 'Unable to save review.' });
  }
});

// ============================================================
// COMMUNITY DISCUSSIONS & REPORTS
// ============================================================
app.get('/api/discussions', async (req, res) => {
  try {
    const bookId = req.query.bookId ? Number(req.query.bookId) : null;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

    const conditions = [];
    if (bookId && Number.isInteger(bookId)) conditions.push(eq(discussions.bookId, bookId));
    if (category && category !== 'All') conditions.push(eq(discussions.category, category));

    const rows = await db
      .select({
        id: discussions.id,
        bookId: discussions.bookId,
        bookTitle: books.title,
        authorId: discussions.authorId,
        authorName: users.displayName,
        authorRole: users.role,
        title: discussions.title,
        body: discussions.body,
        category: discussions.category,
        isAnnouncement: discussions.isAnnouncement,
        isPinned: discussions.isPinned,
        replyCount: discussions.replyCount,
        createdAt: discussions.createdAt,
      })
      .from(discussions)
      .innerJoin(users, eq(discussions.authorId, users.id))
      .leftJoin(books, eq(discussions.bookId, books.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(discussions.isPinned), desc(discussions.createdAt));

    res.json({
      discussions: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('GET /api/discussions failed:', err);
    res.status(500).json({ error: 'Unable to load discussions.' });
  }
});

app.get('/api/discussions/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid discussion ID.' });
    return;
  }
  try {
    const [disc] = await db
      .select({
        id: discussions.id,
        bookId: discussions.bookId,
        bookTitle: books.title,
        authorId: discussions.authorId,
        authorName: users.displayName,
        authorRole: users.role,
        title: discussions.title,
        body: discussions.body,
        category: discussions.category,
        isAnnouncement: discussions.isAnnouncement,
        isPinned: discussions.isPinned,
        replyCount: discussions.replyCount,
        createdAt: discussions.createdAt,
      })
      .from(discussions)
      .innerJoin(users, eq(discussions.authorId, users.id))
      .leftJoin(books, eq(discussions.bookId, books.id))
      .where(eq(discussions.id, id))
      .limit(1);

    if (!disc) {
      res.status(404).json({ error: 'Discussion not found.' });
      return;
    }

    const replies = await db
      .select({
        id: discussionReplies.id,
        discussionId: discussionReplies.discussionId,
        authorId: discussionReplies.authorId,
        authorName: users.displayName,
        authorRole: users.role,
        body: discussionReplies.body,
        createdAt: discussionReplies.createdAt,
      })
      .from(discussionReplies)
      .innerJoin(users, eq(discussionReplies.authorId, users.id))
      .where(eq(discussionReplies.discussionId, id))
      .orderBy(asc(discussionReplies.createdAt));

    res.json({
      discussion: { ...disc, createdAt: disc.createdAt.toISOString() },
      replies: replies.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('GET /api/discussions/:id failed:', err);
    res.status(500).json({ error: 'Unable to load discussion.' });
  }
});

const discussionSchema = z.object({
  title: z.string().min(4).max(160),
  body: z.string().min(8).max(4000),
  category: z.string().min(2).max(50).optional().default('General'),
  bookId: z.number().int().positive().nullable().optional(),
  isAnnouncement: z.boolean().optional(),
});

app.post('/api/discussions', requireAuth, async (req: AuthRequest, res) => {
  const parsed = discussionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a title and thoughtful message.' });
    return;
  }
  try {
    const isAdmin = req.dbUser!.role === 'admin';
    const [created] = await db
      .insert(discussions)
      .values({
        authorId: req.dbUser!.id,
        bookId: parsed.data.bookId ?? null,
        title: parsed.data.title.trim(),
        body: parsed.data.body.trim(),
        category: parsed.data.category,
        isAnnouncement: isAdmin && Boolean(parsed.data.isAnnouncement),
        isPinned: isAdmin && Boolean(parsed.data.isAnnouncement),
      })
      .returning();
    res.status(201).json({ discussion: created });
  } catch (err) {
    console.error('POST /api/discussions failed:', err);
    res.status(500).json({ error: 'Unable to create discussion.' });
  }
});

app.post('/api/discussions/:id/replies', requireAuth, async (req: AuthRequest, res) => {
  const discussionId = Number(req.params.id);
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!Number.isInteger(discussionId) || discussionId <= 0 || body.length < 2) {
    res.status(400).json({ error: 'Please enter a reply.' });
    return;
  }
  try {
    const [disc] = await db
      .select()
      .from(discussions)
      .where(eq(discussions.id, discussionId))
      .limit(1);
    if (!disc) {
      res.status(404).json({ error: 'Discussion not found.' });
      return;
    }

    const [reply] = await db
      .insert(discussionReplies)
      .values({ discussionId, authorId: req.dbUser!.id, body })
      .returning();

    await db
      .update(discussions)
      .set({ replyCount: sql`${discussions.replyCount} + 1` })
      .where(eq(discussions.id, discussionId));

    if (disc.authorId !== req.dbUser!.id) {
      await createNotification(
        disc.authorId,
        'reply',
        'New Discussion Reply',
        `${req.dbUser!.displayName} replied to "${disc.title}".`,
        'community',
        disc.id,
      );
    }
    res.status(201).json({
      reply: {
        ...reply,
        authorName: req.dbUser!.displayName,
        authorRole: req.dbUser!.role,
        createdAt: reply.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('POST reply failed:', err);
    res.status(500).json({ error: 'Unable to post reply.' });
  }
});

const reportSchema = z.object({
  targetType: z.enum(['discussion', 'reply', 'review', 'book', 'user']),
  targetId: z.number().int().positive(),
  reason: z.string().min(4).max(500),
});

app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe the reason for reporting.' });
    return;
  }
  try {
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: req.dbUser!.id,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId,
        reason: parsed.data.reason.trim(),
      })
      .returning();
    res.status(201).json({ report: created });
  } catch (err) {
    console.error('POST /api/reports failed:', err);
    res.status(500).json({ error: 'Unable to submit report.' });
  }
});

// ============================================================
// COMPETITIONS & JUDGING
// ============================================================
app.get('/api/competitions', async (_req, res) => {
  try {
    const rows = await db
      .select({
        comp: competitions,
        entryCount: sql<number>`(SELECT count(*)::int FROM competition_submissions WHERE competition_id = ${competitions.id})`,
        judgeCount: sql<number>`(SELECT count(*)::int FROM competition_judges WHERE competition_id = ${competitions.id})`,
      })
      .from(competitions)
      .orderBy(desc(competitions.createdAt));

    const result = [];
    for (const r of rows) {
      let winnerBookTitle: string | null = null;
      let winnerAuthorName: string | null = null;
      if (r.comp.resultsPublished && r.comp.winnerSubmissionId) {
        const [w] = await db
          .select({ title: books.title, author: users.displayName })
          .from(competitionSubmissions)
          .innerJoin(books, eq(competitionSubmissions.bookId, books.id))
          .innerJoin(users, eq(competitionSubmissions.writerId, users.id))
          .where(eq(competitionSubmissions.id, r.comp.winnerSubmissionId))
          .limit(1);
        winnerBookTitle = w?.title ?? null;
        winnerAuthorName = w?.author ?? null;
      }
      result.push({
        ...r.comp,
        deadline: r.comp.deadline.toISOString(),
        entryCount: r.entryCount,
        judgeCount: r.judgeCount,
        winnerBookTitle,
        winnerAuthorName,
      });
    }
    res.json({ competitions: result });
  } catch (err) {
    console.error('GET /api/competitions failed:', err);
    res.status(500).json({ error: 'Unable to load competitions.' });
  }
});

app.get('/api/competitions/:id', optionalAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid competition ID.' });
    return;
  }
  try {
    const [comp] = await db.select().from(competitions).where(eq(competitions.id, id)).limit(1);
    if (!comp) {
      res.status(404).json({ error: 'Competition not found.' });
      return;
    }

    const assignedJudges = await db
      .select({ id: users.id, displayName: users.displayName, country: users.country })
      .from(competitionJudges)
      .innerJoin(users, eq(competitionJudges.judgeId, users.id))
      .where(eq(competitionJudges.competitionId, id));

    const isAdmin = req.dbUser?.role === 'admin';
    const isAssignedJudge =
      req.dbUser && assignedJudges.some((j) => j.id === req.dbUser!.id);

    const subRows = await db
      .select({
        sub: competitionSubmissions,
        bookTitle: books.title,
        bookGenre: books.genre,
        bookCoverUrl: books.coverUrl,
        bookCoverTheme: books.coverTheme,
        writerName: users.displayName,
      })
      .from(competitionSubmissions)
      .innerJoin(books, eq(competitionSubmissions.bookId, books.id))
      .innerJoin(users, eq(competitionSubmissions.writerId, users.id))
      .where(eq(competitionSubmissions.competitionId, id))
      .orderBy(desc(competitionSubmissions.avgScore), desc(competitionSubmissions.submittedAt));

    const visibleSubmissions = subRows
      .filter((s) => isAdmin || isAssignedJudge || comp.resultsPublished || s.sub.writerId === req.dbUser?.id)
      .map((s) => ({
        ...s.sub,
        submittedAt: s.sub.submittedAt.toISOString(),
        bookTitle: s.bookTitle,
        bookGenre: s.bookGenre,
        bookCoverUrl: s.bookCoverUrl,
        bookCoverTheme: s.bookCoverTheme,
        writerName: s.writerName,
        avgScore: isAdmin || isAssignedJudge || comp.resultsPublished ? s.sub.avgScore : null,
      }));

    res.json({
      competition: {
        ...comp,
        deadline: comp.deadline.toISOString(),
        judges: assignedJudges,
        entryCount: subRows.length,
        judgeCount: assignedJudges.length,
      },
      submissions: visibleSubmissions,
    });
  } catch (err) {
    console.error('GET /api/competitions/:id failed:', err);
    res.status(500).json({ error: 'Unable to load competition details.' });
  }
});

app.post('/api/competitions/:id/enter', requireAuth, requireRoles('writer', 'admin'), async (req: AuthRequest, res) => {
  const competitionId = Number(req.params.id);
  const bookId = Number(req.body?.bookId);
  const statement = typeof req.body?.statement === 'string' ? req.body.statement.trim() : '';

  if (!Number.isInteger(competitionId) || !Number.isInteger(bookId)) {
    res.status(400).json({ error: 'Select a valid manuscript to submit.' });
    return;
  }
  try {
    const [comp] = await db.select().from(competitions).where(eq(competitions.id, competitionId)).limit(1);
    if (!comp || comp.status !== 'open') {
      res.status(400).json({ error: 'This competition is no longer accepting submissions.' });
      return;
    }
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book || book.authorId !== req.dbUser!.id) {
      res.status(403).json({ error: 'You may only enter your own manuscripts.' });
      return;
    }
    const [entry] = await db
      .insert(competitionSubmissions)
      .values({
        competitionId,
        bookId,
        writerId: req.dbUser!.id,
        statement,
        status: 'submitted',
      })
      .onConflictDoNothing()
      .returning();

    if (!entry) {
      res.status(409).json({ error: 'This book has already been entered in this competition.' });
      return;
    }
    res.status(201).json({ submission: entry });
  } catch (err) {
    console.error('Competition enter failed:', err);
    res.status(500).json({ error: 'Unable to submit competition entry.' });
  }
});

// JUDGE DASHBOARD
app.get('/api/judge/assignments', requireAuth, requireRoles('judge', 'admin'), async (req: AuthRequest, res) => {
  try {
    const isAdmin = req.dbUser!.role === 'admin';
    const assignedComps = isAdmin
      ? await db.select().from(competitions).orderBy(desc(competitions.createdAt))
      : await db
          .select({ comp: competitions })
          .from(competitionJudges)
          .innerJoin(competitions, eq(competitionJudges.competitionId, competitions.id))
          .where(eq(competitionJudges.judgeId, req.dbUser!.id))
          .orderBy(desc(competitions.createdAt))
          .then((rows) => rows.map((r) => r.comp));

    const results = [];
    for (const comp of assignedComps) {
      const subs = await db
        .select({
          sub: competitionSubmissions,
          bookTitle: books.title,
          bookGenre: books.genre,
          bookCoverUrl: books.coverUrl,
          bookCoverTheme: books.coverTheme,
          writerName: users.displayName,
        })
        .from(competitionSubmissions)
        .innerJoin(books, eq(competitionSubmissions.bookId, books.id))
        .innerJoin(users, eq(competitionSubmissions.writerId, users.id))
        .where(eq(competitionSubmissions.competitionId, comp.id))
        .orderBy(desc(competitionSubmissions.submittedAt));

      const evalRows = await db
        .select()
        .from(judgeEvaluations)
        .where(eq(judgeEvaluations.judgeId, req.dbUser!.id));
      const evalMap = new Map(evalRows.map((e) => [e.submissionId, e]));

      results.push({
        competition: { ...comp, deadline: comp.deadline.toISOString() },
        submissions: subs.map((s) => ({
          ...s.sub,
          submittedAt: s.sub.submittedAt.toISOString(),
          bookTitle: s.bookTitle,
          bookGenre: s.bookGenre,
          bookCoverUrl: s.bookCoverUrl,
          bookCoverTheme: s.bookCoverTheme,
          writerName: s.writerName,
          myEvaluation: evalMap.get(s.sub.id) ?? null,
        })),
      });
    }
    res.json({ assignments: results });
  } catch (err) {
    console.error('GET /api/judge/assignments failed:', err);
    res.status(500).json({ error: 'Unable to load judge assignments.' });
  }
});

const evalSchema = z.object({
  submissionId: z.number().int().positive(),
  craftScore: z.number().int().min(0).max(25),
  originalityScore: z.number().int().min(0).max(25),
  voiceScore: z.number().int().min(0).max(25),
  impactScore: z.number().int().min(0).max(25),
  feedback: z.string().min(5).max(3000),
});

app.post('/api/judge/evaluations', requireAuth, requireRoles('judge', 'admin'), async (req: AuthRequest, res) => {
  const parsed = evalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'All four criteria (0–25 each) and feedback are required.' });
    return;
  }
  try {
    const d = parsed.data;
    const [sub] = await db
      .select()
      .from(competitionSubmissions)
      .where(eq(competitionSubmissions.id, d.submissionId))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (req.dbUser!.role !== 'admin') {
      const [assigned] = await db
        .select()
        .from(competitionJudges)
        .where(
          and(
            eq(competitionJudges.competitionId, sub.competitionId),
            eq(competitionJudges.judgeId, req.dbUser!.id),
          ),
        )
        .limit(1);
      if (!assigned) {
        res.status(403).json({ error: 'You are not assigned to judge this competition.' });
        return;
      }
    }

    const totalScore = d.craftScore + d.originalityScore + d.voiceScore + d.impactScore;
    await db
      .insert(judgeEvaluations)
      .values({
        submissionId: d.submissionId,
        judgeId: req.dbUser!.id,
        craftScore: d.craftScore,
        originalityScore: d.originalityScore,
        voiceScore: d.voiceScore,
        impactScore: d.impactScore,
        totalScore,
        feedback: d.feedback.trim(),
      })
      .onConflictDoUpdate({
        target: [judgeEvaluations.submissionId, judgeEvaluations.judgeId],
        set: {
          craftScore: d.craftScore,
          originalityScore: d.originalityScore,
          voiceScore: d.voiceScore,
          impactScore: d.impactScore,
          totalScore,
          feedback: d.feedback.trim(),
          updatedAt: new Date(),
        },
      });

    const [avgRow] = await db
      .select({ avg: sql<number>`round(avg(${judgeEvaluations.totalScore})::numeric, 1)::float` })
      .from(judgeEvaluations)
      .where(eq(judgeEvaluations.submissionId, d.submissionId));

    await db
      .update(competitionSubmissions)
      .set({ avgScore: avgRow.avg, status: 'evaluated' })
      .where(eq(competitionSubmissions.id, d.submissionId));

    res.json({ avgScore: avgRow.avg, totalScore });
  } catch (err) {
    console.error('POST evaluation failed:', err);
    res.status(500).json({ error: 'Unable to save evaluation.' });
  }
});

// ============================================================
// NOTIFICATIONS
// ============================================================
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(50);

    res.json({
      notifications: rows.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    });
  } catch (err) {
    console.error('GET /api/notifications failed:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark all notifications read failed:', err);
    res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark notification read failed:', err);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

// ============================================================
// ADMINISTRATOR CONTROL CENTRE
// ============================================================
app.get('/api/admin/overview', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const [userCounts] = await db
      .select({
        totalUsers: sql<number>`count(*)::int`,
        readers: sql<number>`count(*) filter (where role = 'reader')::int`,
        writers: sql<number>`count(*) filter (where role = 'writer')::int`,
        judges: sql<number>`count(*) filter (where role = 'judge')::int`,
      })
      .from(users);

    const [bookCounts] = await db
      .select({
        publishedBooks: sql<number>`count(*) filter (where status = 'published')::int`,
        pendingBooks: sql<number>`count(*) filter (where status = 'pending')::int`,
        totalReads: sql<number>`coalesce(sum(read_count), 0)::int`,
      })
      .from(books);

    const [{ count: competitionCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(competitions);

    const [{ count: openReports }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reports)
      .where(eq(reports.status, 'open'));

    const activityRows = await db
      .select({
        date: readingActivityLogs.activityDate,
        sessions: sql<number>`count(*)::int`,
        minutes: sql<number>`coalesce(sum(minutes_read), 0)::int`,
      })
      .from(readingActivityLogs)
      .groupBy(readingActivityLogs.activityDate)
      .orderBy(asc(readingActivityLogs.activityDate))
      .limit(14);

    const genreRows = await db
      .select({
        genre: books.genre,
        count: sql<number>`count(*)::int`,
        reads: sql<number>`coalesce(sum(read_count), 0)::int`,
      })
      .from(books)
      .where(eq(books.status, 'published'))
      .groupBy(books.genre)
      .orderBy(desc(sql`sum(read_count)`));

    res.json({
      stats: {
        ...userCounts,
        ...bookCounts,
        competitionCount,
        openReports,
      },
      activity: activityRows,
      genres: genreRows,
    });
  } catch (err) {
    console.error('GET /api/admin/overview failed:', err);
    res.status(500).json({ error: 'Unable to load admin overview.' });
  }
});

app.get('/api/admin/books', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        book: books,
        authorName: users.displayName,
        authorCountry: users.country,
        chapterCount: sql<number>`(SELECT count(*)::int FROM chapters WHERE chapters.book_id = ${books.id})`,
      })
      .from(books)
      .innerJoin(users, eq(books.authorId, users.id))
      .orderBy(desc(books.createdAt));

    res.json({ books: rows.map(toSafeBook) });
  } catch (err) {
    console.error('GET /api/admin/books failed:', err);
    res.status(500).json({ error: 'Unable to load submissions.' });
  }
});

const reviewBookSchema = z.object({
  decision: z.enum(['publish', 'reject', 'toggle_featured']),
  feedback: z.string().max(1000).optional(),
});

app.post('/api/admin/books/:id/review', requireAuth, requireRoles('admin'), async (req, res) => {
  const bookId = Number(req.params.id);
  const parsed = reviewBookSchema.safeParse(req.body);
  if (!Number.isInteger(bookId) || !parsed.success) {
    res.status(400).json({ error: 'Invalid review request.' });
    return;
  }
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book) {
      res.status(404).json({ error: 'Book not found.' });
      return;
    }

    if (parsed.data.decision === 'toggle_featured') {
      const [updated] = await db
        .update(books)
        .set({ isFeatured: !book.isFeatured, updatedAt: new Date() })
        .where(eq(books.id, bookId))
        .returning();
      apiCache.invalidatePrefix('books:');
      res.json({ book: updated });
      return;
    }

    if (parsed.data.decision === 'publish') {
      const [updated] = await db
        .update(books)
        .set({
          status: 'published',
          rejectionFeedback: null,
          publishedAt: book.publishedAt ?? new Date(),
          updatedAt: new Date(),
        })
        .where(eq(books.id, bookId))
        .returning();

      await createNotification(
        book.authorId,
        'approval',
        'Book Published',
        `Congratulations! "${book.title}" has been approved and published on InkRoute Africa.`,
        'book',
        book.id,
      );
      apiCache.invalidatePrefix('books:');
      apiCache.invalidatePrefix('authors:');
      res.json({ book: updated });
      return;
    }

    const feedback = parsed.data.feedback?.trim() || 'Please review formatting and resubmit.';
    const [updated] = await db
      .update(books)
      .set({
        status: 'rejected',
        rejectionFeedback: feedback,
        isFeatured: false,
        updatedAt: new Date(),
      })
      .where(eq(books.id, bookId))
      .returning();

    await createNotification(
      book.authorId,
      'rejection',
      'Editorial Feedback on Submission',
      `"${book.title}" requires revisions: ${feedback}`,
      'writer',
      book.id,
    );
    apiCache.invalidatePrefix('books:');
    res.json({ book: updated });
  } catch (err) {
    console.error('Admin review failed:', err);
    res.status(500).json({ error: 'Unable to update publication status.' });
  }
});

const monetizationSchema = z.object({
  monetizationTier: z.enum(['free', 'subscription', 'paid']),
  priceCents: z.number().int().min(0).max(500_000),
  royaltyPercent: z.number().int().min(0).max(95),
  sponsorName: z.string().max(120).nullable().optional(),
});

app.patch('/api/admin/books/:id/monetization', requireAuth, requireRoles('admin'), async (req, res) => {
  const bookId = Number(req.params.id);
  const parsed = monetizationSchema.safeParse(req.body);
  if (!Number.isInteger(bookId) || !parsed.success) {
    res.status(400).json({ error: 'Invalid monetization settings.' });
    return;
  }
  try {
    const [updated] = await db
      .update(books)
      .set({
        monetizationTier: parsed.data.monetizationTier,
        priceCents: parsed.data.priceCents,
        royaltyPercent: parsed.data.royaltyPercent,
        sponsorName: parsed.data.sponsorName?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(books.id, bookId))
      .returning();
    apiCache.invalidatePrefix('books:');
    res.json({ book: updated });
  } catch (err) {
    console.error('Monetization update failed:', err);
    res.status(500).json({ error: 'Unable to update monetization settings.' });
  }
});

app.get('/api/admin/users', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        status: users.status,
        country: users.country,
        isFeaturedAuthor: users.isFeaturedAuthor,
        createdAt: users.createdAt,
        bookCount: sql<number>`(SELECT count(*)::int FROM books WHERE books.author_id = ${users.id})`,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    res.json({ users: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
  } catch (err) {
    console.error('GET /api/admin/users failed:', err);
    res.status(500).json({ error: 'Unable to load users.' });
  }
});

const adminUserUpdateSchema = z.object({
  role: z.enum(['reader', 'writer', 'judge']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  isFeaturedAuthor: z.boolean().optional(),
});

app.patch('/api/admin/users/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const userId = Number(req.params.id);
  const parsed = adminUserUpdateSchema.safeParse(req.body);
  if (!Number.isInteger(userId) || !parsed.success) {
    res.status(400).json({ error: 'Invalid user update.' });
    return;
  }
  try {
    const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.role === 'admin' && (parsed.data.role !== undefined || parsed.data.status !== undefined)) {
      res.status(403).json({ error: 'Administrator account cannot be modified here.' });
      return;
    }

    const updateValues: Partial<typeof users.$inferInsert> = {
      ...parsed.data,
      updatedAt: new Date(),
    };
    const promotingToJudge = parsed.data.role === 'judge' && target.role !== 'judge';
    if (promotingToJudge) {
      updateValues.onboardingComplete = true;
    }

    const [updated] = await db
      .update(users)
      .set(updateValues)
      .where(eq(users.id, userId))
      .returning();

    if (promotingToJudge) {
      await createNotification(
        updated.id,
        'competition',
        'Judge Account Activated',
        'You have been invited as a Judge on InkRoute Africa. Open the Judge Dashboard from your account menu.',
        'judge',
      );
    }

    apiCache.invalidatePrefix('authors:');
    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH /api/admin/users failed:', err);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

// Judge Invitations Management
const judgeInviteSchema = z.object({
  email: z.string().trim().email().max(180),
  competitionId: z.number().int().positive().nullable().optional(),
  note: z.string().trim().max(400).optional(),
});

app.get('/api/admin/judge-invitations', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: judgeInvitations.id,
        email: judgeInvitations.email,
        competitionId: judgeInvitations.competitionId,
        competitionTitle: competitions.title,
        note: judgeInvitations.note,
        status: judgeInvitations.status,
        createdAt: judgeInvitations.createdAt,
        acceptedAt: judgeInvitations.acceptedAt,
      })
      .from(judgeInvitations)
      .leftJoin(competitions, eq(judgeInvitations.competitionId, competitions.id))
      .orderBy(desc(judgeInvitations.createdAt));

    res.json({
      invitations: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        acceptedAt: r.acceptedAt ? r.acceptedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error('GET /api/admin/judge-invitations failed:', err);
    res.status(500).json({ error: 'Unable to load judge invitations.' });
  }
});

app.post('/api/admin/judge-invitations', requireAuth, requireRoles('admin'), async (req: AuthRequest, res) => {
  const parsed = judgeInviteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const competitionId = parsed.data.competitionId ?? null;
  const note = parsed.data.note ?? '';

  if (email === 'preciousjace715@gmail.com') {
    res.status(400).json({ error: 'The platform administrator cannot be invited as a judge.' });
    return;
  }

  try {
    if (competitionId) {
      const [comp] = await db
        .select({ id: competitions.id })
        .from(competitions)
        .where(eq(competitions.id, competitionId))
        .limit(1);
      if (!comp) {
        res.status(404).json({ error: 'Selected competition was not found.' });
        return;
      }
    }

    const [existingUser] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    if (existingUser?.role === 'admin') {
      res.status(400).json({ error: 'Administrator accounts cannot be invited as judges.' });
      return;
    }

    if (existingUser) {
      await db
        .update(users)
        .set({ role: 'judge', onboardingComplete: true, updatedAt: new Date() })
        .where(eq(users.id, existingUser.id));

      if (competitionId) {
        await db
          .insert(competitionJudges)
          .values({ competitionId, judgeId: existingUser.id })
          .onConflictDoNothing();
      }

      const [invitation] = await db
        .insert(judgeInvitations)
        .values({
          email,
          invitedById: req.dbUser!.id,
          competitionId,
          note,
          status: 'accepted',
          acceptedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: judgeInvitations.email,
          set: {
            invitedById: req.dbUser!.id,
            competitionId,
            note,
            status: 'accepted',
            acceptedAt: new Date(),
          },
        })
        .returning();

      await createNotification(
        existingUser.id,
        'competition',
        'Judge Account Activated',
        'You have been invited as a Judge on InkRoute Africa. Open the Judge Dashboard from your account menu.',
        'judge',
        competitionId ?? undefined,
      );

      apiCache.invalidatePrefix('authors:');
      res.status(201).json({
        upgradedImmediately: true,
        invitation: {
          ...invitation,
          createdAt: invitation.createdAt.toISOString(),
          acceptedAt: invitation.acceptedAt ? invitation.acceptedAt.toISOString() : null,
        },
      });
      return;
    }

    const [invitation] = await db
      .insert(judgeInvitations)
      .values({
        email,
        invitedById: req.dbUser!.id,
        competitionId,
        note,
        status: 'pending',
        acceptedAt: null,
      })
      .onConflictDoUpdate({
        target: judgeInvitations.email,
        set: {
          invitedById: req.dbUser!.id,
          competitionId,
          note,
          status: 'pending',
          acceptedAt: null,
        },
      })
      .returning();

    res.status(201).json({
      upgradedImmediately: false,
      invitation: {
        ...invitation,
        createdAt: invitation.createdAt.toISOString(),
        acceptedAt: null,
      },
    });
  } catch (err) {
    console.error('POST /api/admin/judge-invitations failed:', err);
    res.status(500).json({ error: 'Unable to send judge invitation.' });
  }
});

app.delete('/api/admin/judge-invitations/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const inviteId = Number(req.params.id);
  if (!Number.isInteger(inviteId)) {
    res.status(400).json({ error: 'Invalid invitation ID.' });
    return;
  }
  try {
    const [updated] = await db
      .update(judgeInvitations)
      .set({ status: 'revoked' })
      .where(and(eq(judgeInvitations.id, inviteId), eq(judgeInvitations.status, 'pending')))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Pending invitation not found.' });
      return;
    }
    res.json({ invitation: updated });
  } catch (err) {
    console.error('DELETE /api/admin/judge-invitations failed:', err);
    res.status(500).json({ error: 'Unable to revoke invitation.' });
  }
});

app.get('/api/admin/reports', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: reports.id,
        targetType: reports.targetType,
        targetId: reports.targetId,
        reason: reports.reason,
        status: reports.status,
        adminNote: reports.adminNote,
        createdAt: reports.createdAt,
        reporterName: users.displayName,
      })
      .from(reports)
      .innerJoin(users, eq(reports.reporterId, users.id))
      .orderBy(desc(reports.createdAt));

    res.json({ reports: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
  } catch (err) {
    console.error('GET /api/admin/reports failed:', err);
    res.status(500).json({ error: 'Unable to load reports.' });
  }
});

app.patch('/api/admin/reports/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const action = req.body?.action as string;
  const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim() : '';

  try {
    const [rep] = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
    if (!rep) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    if (action === 'remove_content') {
      if (rep.targetType === 'discussion') {
        await db.delete(discussions).where(eq(discussions.id, rep.targetId));
      } else if (rep.targetType === 'reply') {
        await db.delete(discussionReplies).where(eq(discussionReplies.id, rep.targetId));
      } else if (rep.targetType === 'review') {
        await db.delete(reviews).where(eq(reviews.id, rep.targetId));
      } else if (rep.targetType === 'book') {
        await db.update(books).set({ status: 'withdrawn' }).where(eq(books.id, rep.targetId));
      }
      apiCache.invalidatePrefix('books:');
    }

    const [updated] = await db
      .update(reports)
      .set({
        status: action === 'dismiss' ? 'dismissed' : 'resolved',
        adminNote: adminNote || (action === 'remove_content' ? 'Content removed.' : 'Dismissed.'),
      })
      .where(eq(reports.id, id))
      .returning();

    res.json({ report: updated });
  } catch (err) {
    console.error('Report moderation failed:', err);
    res.status(500).json({ error: 'Unable to resolve report.' });
  }
});

const createCompSchema = z.object({
  title: z.string().min(4).max(160),
  description: z.string().min(10).max(2000),
  eligibility: z.string().min(4).max(1000),
  category: z.string().min(2).max(80),
  prizeDescription: z.string().max(400).optional().default(''),
  deadline: z.string().min(4),
});

app.post('/api/admin/competitions', requireAuth, requireRoles('admin'), async (req, res) => {
  const parsed = createCompSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all competition fields.' });
    return;
  }
  const deadline = new Date(parsed.data.deadline);
  if (Number.isNaN(deadline.getTime())) {
    res.status(400).json({ error: 'Please provide a valid deadline date.' });
    return;
  }
  try {
    const [created] = await db
      .insert(competitions)
      .values({
        title: parsed.data.title.trim(),
        description: parsed.data.description.trim(),
        eligibility: parsed.data.eligibility.trim(),
        category: parsed.data.category.trim(),
        prizeDescription: parsed.data.prizeDescription.trim(),
        deadline,
        status: 'open',
      })
      .returning();
    res.status(201).json({ competition: created });
  } catch (err) {
    console.error('Create competition failed:', err);
    res.status(500).json({ error: 'Unable to create competition.' });
  }
});

app.post('/api/admin/competitions/:id/judges', requireAuth, requireRoles('admin'), async (req, res) => {
  const competitionId = Number(req.params.id);
  const judgeId = Number(req.body?.judgeId);
  if (!Number.isInteger(competitionId) || !Number.isInteger(judgeId)) {
    res.status(400).json({ error: 'Invalid competition or judge ID.' });
    return;
  }
  try {
    await db
      .insert(competitionJudges)
      .values({ competitionId, judgeId })
      .onConflictDoNothing();

    await createNotification(
      judgeId,
      'competition',
      'New Judging Assignment',
      'You have been assigned to evaluate entries in an InkRoute Africa competition.',
      'judge',
      competitionId,
    );
    res.json({ assigned: true });
  } catch (err) {
    console.error('Assign judge failed:', err);
    res.status(500).json({ error: 'Unable to assign judge.' });
  }
});

app.post('/api/admin/competitions/:id/publish-results', requireAuth, requireRoles('admin'), async (req, res) => {
  const competitionId = Number(req.params.id);
  const winnerSubmissionId = Number(req.body?.winnerSubmissionId);
  try {
    const [comp] = await db.select().from(competitions).where(eq(competitions.id, competitionId)).limit(1);
    if (!comp) {
      res.status(404).json({ error: 'Competition not found.' });
      return;
    }

    await db
      .update(competitions)
      .set({
        status: 'completed',
        resultsPublished: true,
        winnerSubmissionId: Number.isInteger(winnerSubmissionId) ? winnerSubmissionId : null,
      })
      .where(eq(competitions.id, competitionId));

    if (Number.isInteger(winnerSubmissionId)) {
      await db
        .update(competitionSubmissions)
        .set({ status: 'winner' })
        .where(eq(competitionSubmissions.id, winnerSubmissionId));

      const [winnerSub] = await db
        .select()
        .from(competitionSubmissions)
        .where(eq(competitionSubmissions.id, winnerSubmissionId))
        .limit(1);

      if (winnerSub) {
        await createNotification(
          winnerSub.writerId,
          'competition_result',
          'Competition Winner Announced',
          `Congratulations! Your entry won "${comp.title}".`,
          'competitions',
          competitionId,
        );
      }
    }
    res.json({ published: true });
  } catch (err) {
    console.error('Publish competition results failed:', err);
    res.status(500).json({ error: 'Unable to publish results.' });
  }
});

// Error fallback for /api
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

// ============================================================
// VITE DEV / STATIC PRODUCTION SERVING
// ============================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InkRoute Africa server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
