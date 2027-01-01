import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull(),
    role: text('role').notNull().default('reader'), // 'reader' | 'writer' | 'judge' | 'admin'
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    bio: text('bio').notNull().default(''),
    avatarUrl: text('avatar_url'),
    country: text('country').notNull().default(''),
    genres: jsonb('genres').$type<string[]>().notNull().default([]),
    achievements: jsonb('achievements').$type<string[]>().notNull().default([]),
    awards: jsonb('awards').$type<string[]>().notNull().default([]),
    socialLinks: jsonb('social_links').$type<Record<string, string>>().notNull().default({}),
    emailVerified: boolean('email_verified').notNull().default(false),
    isFeaturedAuthor: boolean('is_featured_author').notNull().default(false),
    onboardingComplete: boolean('onboarding_complete').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    index('users_status_idx').on(table.status),
    index('users_featured_idx').on(table.isFeaturedAuthor),
  ],
);

export const follows = pgTable(
  'follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('follows_unique_idx').on(table.followerId, table.followingId),
    index('follows_following_idx').on(table.followingId),
  ],
);

export const books = pgTable(
  'books',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    subtitle: text('subtitle').notNull().default(''),
    description: text('description').notNull(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    genre: text('genre').notNull(),
    language: text('language').notNull().default('English'),
    coverUrl: text('cover_url'),
    coverTheme: text('cover_theme').notNull().default('walnut'),
    manuscriptFilename: text('manuscript_filename'),
    status: text('status').notNull().default('pending'), // 'pending' | 'published' | 'rejected' | 'withdrawn'
    rejectionFeedback: text('rejection_feedback'),
    isFeatured: boolean('is_featured').notNull().default(false),
    monetizationTier: text('monetization_tier').notNull().default('free'), // 'free' | 'subscription' | 'paid'
    priceCents: integer('price_cents').notNull().default(0),
    royaltyPercent: integer('royalty_percent').notNull().default(70),
    sponsorName: text('sponsor_name'),
    wordCount: integer('word_count').notNull().default(0),
    readCount: integer('read_count').notNull().default(0),
    ratingAvg: real('rating_avg').notNull().default(0),
    ratingCount: integer('rating_count').notNull().default(0),
    publishedAt: timestamp('published_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('books_status_idx').on(table.status),
    index('books_genre_idx').on(table.genre),
    index('books_author_idx').on(table.authorId),
    index('books_featured_idx').on(table.isFeatured),
    index('books_reads_idx').on(table.readCount),
    index('books_published_idx').on(table.publishedAt),
  ],
);

export const chapters = pgTable(
  'chapters',
  {
    id: serial('id').primaryKey(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    chapterNumber: integer('chapter_number').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    wordCount: integer('word_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('chapters_book_num_idx').on(table.bookId, table.chapterNumber),
    index('chapters_book_idx').on(table.bookId),
  ],
);

export const readingList = pgTable(
  'reading_list',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    shelf: text('shelf').notNull().default('saved'), // 'saved' | 'reading' | 'completed'
    currentChapterNumber: integer('current_chapter_number').notNull().default(1),
    scrollPercent: real('scroll_percent').notNull().default(0),
    progressPercent: integer('progress_percent').notNull().default(0),
    lastReadAt: timestamp('last_read_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reading_list_unique_idx').on(table.userId, table.bookId),
    index('reading_list_user_shelf_idx').on(table.userId, table.shelf),
  ],
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    chapterNumber: integer('chapter_number').notNull(),
    chapterTitle: text('chapter_title').notNull(),
    label: text('label').notNull().default(''),
    positionPercent: integer('position_percent').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('bookmarks_user_book_idx').on(table.userId, table.bookId)],
);

export const highlights = pgTable(
  'highlights',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    chapterNumber: integer('chapter_number').notNull(),
    selectedText: text('selected_text').notNull(),
    note: text('note').notNull().default(''),
    color: text('color').notNull().default('gold'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('highlights_user_book_idx').on(table.userId, table.bookId)],
);

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    rating: integer('rating').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('reviews_unique_idx').on(table.bookId, table.userId),
    index('reviews_book_idx').on(table.bookId),
  ],
);

export const discussions = pgTable(
  'discussions',
  {
    id: serial('id').primaryKey(),
    bookId: integer('book_id').references(() => books.id, { onDelete: 'set null' }),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    category: text('category').notNull().default('General'),
    isAnnouncement: boolean('is_announcement').notNull().default(false),
    isPinned: boolean('is_pinned').notNull().default(false),
    replyCount: integer('reply_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('discussions_book_idx').on(table.bookId),
    index('discussions_created_idx').on(table.createdAt),
  ],
);

export const discussionReplies = pgTable(
  'discussion_replies',
  {
    id: serial('id').primaryKey(),
    discussionId: integer('discussion_id')
      .references(() => discussions.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('replies_discussion_idx').on(table.discussionId)],
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(), // 'discussion' | 'reply' | 'review' | 'book' | 'user'
    targetId: integer('target_id').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'resolved' | 'dismissed'
    adminNote: text('admin_note'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status)],
);

export const competitions = pgTable(
  'competitions',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    eligibility: text('eligibility').notNull(),
    category: text('category').notNull(),
    prizeDescription: text('prize_description').notNull().default(''),
    deadline: timestamp('deadline').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'judging' | 'completed'
    resultsPublished: boolean('results_published').notNull().default(false),
    winnerSubmissionId: integer('winner_submission_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('competitions_status_idx').on(table.status)],
);

export const competitionJudges = pgTable(
  'competition_judges',
  {
    id: serial('id').primaryKey(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    judgeId: integer('judge_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('comp_judges_unique_idx').on(table.competitionId, table.judgeId)],
);

export const judgeInvitations = pgTable(
  'judge_invitations',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    invitedById: integer('invited_by_id')
      .references(() => users.id, { onDelete: 'set null' }),
    competitionId: integer('competition_id').references(() => competitions.id, {
      onDelete: 'set null',
    }),
    note: text('note').notNull().default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'revoked'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    acceptedAt: timestamp('accepted_at'),
  },
  (table) => [index('judge_invites_status_idx').on(table.status)],
);

export const competitionSubmissions = pgTable(
  'competition_submissions',
  {
    id: serial('id').primaryKey(),
    competitionId: integer('competition_id')
      .references(() => competitions.id, { onDelete: 'cascade' })
      .notNull(),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    writerId: integer('writer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    statement: text('statement').notNull().default(''),
    avgScore: real('avg_score'),
    status: text('status').notNull().default('submitted'), // 'submitted' | 'evaluated' | 'shortlisted' | 'winner'
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('comp_subs_unique_idx').on(table.competitionId, table.bookId),
    index('comp_subs_comp_idx').on(table.competitionId),
  ],
);

export const judgeEvaluations = pgTable(
  'judge_evaluations',
  {
    id: serial('id').primaryKey(),
    submissionId: integer('submission_id')
      .references(() => competitionSubmissions.id, { onDelete: 'cascade' })
      .notNull(),
    judgeId: integer('judge_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    craftScore: integer('craft_score').notNull(),
    originalityScore: integer('originality_score').notNull(),
    voiceScore: integer('voice_score').notNull(),
    impactScore: integer('impact_score').notNull(),
    totalScore: real('total_score').notNull(),
    feedback: text('feedback').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('judge_eval_unique_idx').on(table.submissionId, table.judgeId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    linkView: text('link_view'),
    linkId: integer('link_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_read_idx').on(table.userId, table.isRead),
    index('notifications_created_idx').on(table.createdAt),
  ],
);

export const readingActivityLogs = pgTable(
  'reading_activity_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    bookId: integer('book_id')
      .references(() => books.id, { onDelete: 'cascade' })
      .notNull(),
    chapterNumber: integer('chapter_number').notNull().default(1),
    minutesRead: integer('minutes_read').notNull().default(5),
    activityDate: text('activity_date').notNull(), // YYYY-MM-DD
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('activity_date_idx').on(table.activityDate),
    index('activity_book_idx').on(table.bookId),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  books: many(books),
  readingList: many(readingList),
  reviews: many(reviews),
  discussions: many(discussions),
  notifications: many(notifications),
}));

export const booksRelations = relations(books, ({ one, many }) => ({
  author: one(users, {
    fields: [books.authorId],
    references: [users.id],
  }),
  chapters: many(chapters),
  reviews: many(reviews),
  discussions: many(discussions),
}));

export const chaptersRelations = relations(chapters, ({ one }) => ({
  book: one(books, {
    fields: [chapters.bookId],
    references: [books.id],
  }),
}));
