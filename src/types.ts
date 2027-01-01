export type UserRole = 'reader' | 'writer' | 'judge' | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'suspended';
  bio: string;
  avatarUrl: string | null;
  country: string;
  genres: string[];
  achievements: string[];
  awards: string[];
  socialLinks: Record<string, string>;
  emailVerified: boolean;
  isFeaturedAuthor: boolean;
  onboardingComplete: boolean;
  createdAt: string;
  unreadNotifications?: number;
  followingIds?: number[];
}

export interface BookSummary {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  authorId: number;
  authorName: string;
  authorCountry: string;
  genre: string;
  language: string;
  coverUrl: string | null;
  coverTheme: string;
  status: 'pending' | 'published' | 'rejected' | 'withdrawn';
  rejectionFeedback: string | null;
  isFeatured: boolean;
  monetizationTier: 'free' | 'subscription' | 'paid';
  priceCents: number;
  royaltyPercent: number;
  sponsorName: string | null;
  wordCount: number;
  readCount: number;
  ratingAvg: number;
  ratingCount: number;
  publishedAt: string | null;
  createdAt: string;
  chapterCount?: number;
}

export interface ChapterData {
  id?: number;
  chapterNumber: number;
  title: string;
  content: string;
  wordCount: number;
}

export interface ReviewItem {
  id: number;
  bookId: number;
  userId: number;
  userName: string;
  rating: number;
  body: string;
  createdAt: string;
}

export interface ReadingProgressItem {
  id: number;
  bookId: number;
  shelf: 'saved' | 'reading' | 'completed';
  currentChapterNumber: number;
  scrollPercent: number;
  progressPercent: number;
  lastReadAt: string;
  book?: BookSummary;
}

export interface BookmarkItem {
  id: number;
  bookId: number;
  chapterNumber: number;
  chapterTitle: string;
  label: string;
  positionPercent: number;
  bookTitle?: string;
  createdAt: string;
}

export interface HighlightItem {
  id: number;
  bookId: number;
  chapterNumber: number;
  selectedText: string;
  note: string;
  color: string;
  bookTitle?: string;
  createdAt: string;
}

export interface AuthorProfile {
  id: number;
  displayName: string;
  country: string;
  bio: string;
  avatarUrl: string | null;
  genres: string[];
  achievements: string[];
  awards: string[];
  socialLinks: Record<string, string>;
  isFeaturedAuthor: boolean;
  bookCount: number;
  followerCount: number;
  isFollowing?: boolean;
  books?: BookSummary[];
  recentReviews?: ReviewItem[];
}

export interface DiscussionItem {
  id: number;
  bookId: number | null;
  bookTitle: string | null;
  authorId: number;
  authorName: string;
  authorRole: string;
  title: string;
  body: string;
  category: string;
  isAnnouncement: boolean;
  isPinned: boolean;
  replyCount: number;
  createdAt: string;
}

export interface DiscussionReplyItem {
  id: number;
  discussionId: number;
  authorId: number;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
}

export interface CompetitionItem {
  id: number;
  title: string;
  description: string;
  eligibility: string;
  category: string;
  prizeDescription: string;
  deadline: string;
  status: 'open' | 'judging' | 'completed';
  resultsPublished: boolean;
  winnerSubmissionId: number | null;
  entryCount: number;
  judgeCount: number;
  judges?: { id: number; displayName: string; country: string }[];
  winnerBookTitle?: string | null;
  winnerAuthorName?: string | null;
}

export interface CompetitionSubmissionItem {
  id: number;
  competitionId: number;
  bookId: number;
  bookTitle: string;
  bookGenre: string;
  bookCoverUrl: string | null;
  bookCoverTheme: string;
  writerId: number;
  writerName: string;
  statement: string;
  avgScore: number | null;
  status: string;
  submittedAt: string;
  myEvaluation?: {
    craftScore: number;
    originalityScore: number;
    voiceScore: number;
    impactScore: number;
    totalScore: number;
    feedback: string;
  } | null;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  linkView: string | null;
  linkId: number | null;
  isRead: boolean;
  createdAt: string;
}

export const GENRES = [
  'Literary Fiction',
  'Historical Fiction',
  'Poetry',
  'Contemporary Drama',
  'Speculative Fiction',
  'Short Stories',
  'Essays',
  'Non-Fiction',
  'Memoir',
  'Folklore & Myth',
] as const;

export const COVER_THEMES: Record<string, { bg: string; accent: string; text: string; border: string }> = {
  walnut: { bg: 'from-[#3D2B1F] to-[#261A12]', accent: '#C89F5C', text: '#F5EFE6', border: '#6B4E37' },
  ochre: { bg: 'from-[#8A5A32] to-[#59361B]', accent: '#F2D9A8', text: '#FAF6EE', border: '#A87649' },
  espresso: { bg: 'from-[#2A211C] to-[#17120F]', accent: '#C9A255', text: '#F0EAE0', border: '#4A3B31' },
  bronze: { bg: 'from-[#5C4426] to-[#3B2A16]', accent: '#E5C687', text: '#FBF7F0', border: '#87673E' },
  stone: { bg: 'from-[#6A5F54] to-[#463D35]', accent: '#E8DEC8', text: '#FAF7F2', border: '#8C7E70' },
  umber: { bg: 'from-[#4F3526] to-[#2E1E15]', accent: '#D6B174', text: '#F7F1E8', border: '#75503A' },
  charcoal: { bg: 'from-[#2B2927] to-[#1A1816]', accent: '#C7A96D', text: '#EFECE6', border: '#4A4642' },
  sand: { bg: 'from-[#9E8768] to-[#6E5C44]', accent: '#FFF8EA', text: '#FAF6F0', border: '#BBA381' },
};

export type AppView =
  | 'home'
  | 'discover'
  | 'book'
  | 'reader'
  | 'library'
  | 'writer'
  | 'judge'
  | 'admin'
  | 'community'
  | 'competitions'
  | 'authors'
  | 'author'
  | 'profile';
