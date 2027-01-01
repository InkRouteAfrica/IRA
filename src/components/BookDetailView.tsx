import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Bookmark, BookOpen, Flag, Star } from 'lucide-react';
import { authFetch, optionalAuthFetch } from '../lib/firebase.ts';
import type { BookSummary, ReviewItem, UserProfile } from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface BookDetailViewProps {
  bookId: number;
  user: UserProfile | null;
  onBack: () => void;
  onStartReading: (bookId: number, chapterNumber?: number) => void;
  onOpenAuthor: (authorId: number) => void;
  onRequireAuth: () => void;
}

interface ChapterMeta {
  id: number;
  chapterNumber: number;
  title: string;
  wordCount: number;
}

export function BookDetailView({
  bookId,
  user,
  onBack,
  onStartReading,
  onOpenAuthor,
  onRequireAuth,
}: BookDetailViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [book, setBook] = useState<BookSummary | null>(null);
  const [author, setAuthor] = useState<{ id: number; displayName: string; country: string; bio: string; avatarUrl: string | null } | null>(null);
  const [chapters, setChapters] = useState<ChapterMeta[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [shelf, setShelf] = useState<string | null>(null);
  const [progressPct, setProgressPct] = useState(0);

  const [rating, setRating] = useState(5);
  const [reviewBody, setReviewBody] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewNotice, setReviewNotice] = useState('');

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);

  const loadBook = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch(`/api/books/${bookId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load book.');
      setBook(data.book);
      setAuthor(data.author);
      setChapters(data.chapters || []);
      setReviews(data.reviews || []);
      setShelf(data.progress?.shelf ?? null);
      setProgressPct(data.progress?.progressPercent ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load book.');
    } finally {
      setLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    loadBook();
  }, [loadBook]);

  const handleSaveShelf = async (nextShelf: 'saved' | 'reading' | 'completed') => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await authFetch('/api/reading-list', {
        method: 'PUT',
        body: JSON.stringify({ bookId, shelf: nextShelf }),
      });
      if (res.ok) {
        setShelf(nextShelf);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setSavingReview(true);
    setReviewNotice('');
    try {
      const res = await authFetch(`/api/books/${bookId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, body: reviewBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save review.');
      setReviewBody('');
      setReviewNotice('Review published.');
      await loadBook();
    } catch (err) {
      setReviewNotice(err instanceof Error ? err.message : 'Failed to submit review.');
    } finally {
      setSavingReview(false);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'book', targetId: bookId, reason: reportReason }),
    });
    if (res.ok) {
      setReportSent(true);
      setReportOpen(false);
      setReportReason('');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-20 text-center text-sm text-[#7C7064]">
        Opening catalog record...
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">
          {error || 'Edition unavailable'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 text-sm font-medium text-[#6B4423] dark:text-[#C89F5C] hover:underline cursor-pointer"
        >
          Return to Discover
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-[#7C7064] dark:text-[#988B7F] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3] mb-8 cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back</span>
      </button>

      {/* Top Monograph Presentation */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#E5DDD0] dark:border-[#2C2520]">
        <div className="md:col-span-4 max-w-[290px] mx-auto md:mx-0 w-full">
          <BookCover
            title={book.title}
            authorName={book.authorName}
            coverUrl={book.coverUrl}
            coverTheme={book.coverTheme}
            genre={book.genre}
          />
        </div>

        <div className="md:col-span-8 flex flex-col justify-center space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C7064] dark:text-[#988B7F]">
            <span>{book.genre}</span>
            <span aria-hidden="true">·</span>
            <span>{book.language}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{book.wordCount.toLocaleString()} words</span>
          </div>

          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] text-balance leading-tight">
              {book.title}
            </h1>
            {book.subtitle && (
              <p className="mt-2 font-reading italic text-lg text-[#5C5248] dark:text-[#C6BAB0]">
                {book.subtitle}
              </p>
            )}
            <p className="mt-3 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
              By{' '}
              <button
                type="button"
                onClick={() => onOpenAuthor(book.authorId)}
                className="font-semibold text-[#1F1A17] dark:text-[#F2ECE3] hover:text-[#6B4423] dark:hover:text-[#C89F5C] underline-offset-4 hover:underline cursor-pointer"
              >
                {book.authorName}
              </button>
              {book.authorCountry ? ` · ${book.authorCountry}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-5 text-sm text-[#5C5248] dark:text-[#C6BAB0] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <Star className="h-4 w-4 fill-[#A67C37] text-[#A67C37]" />
              <strong className="text-[#1F1A17] dark:text-[#F2ECE3]">
                {book.ratingCount > 0 ? book.ratingAvg.toFixed(1) : 'New'}
              </strong>
              <span className="text-xs text-[#7C7064]">({book.ratingCount} reviews)</span>
            </span>
            <span>{book.readCount.toLocaleString()} reads</span>
            {progressPct > 0 && (
              <span className="text-[#6B4423] dark:text-[#D4AE6A] font-medium">
                {progressPct}% read
              </span>
            )}
          </div>

          <p className="font-reading text-base leading-relaxed text-[#4A4139] dark:text-[#D2C7BC] max-w-2xl">
            {book.description}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onStartReading(book.id)}
              className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-6 py-2.5 text-sm font-medium text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] transition-colors cursor-pointer"
            >
              <BookOpen className="h-4 w-4" />
              <span>{progressPct > 0 ? 'Continue Reading' : 'Open Reading Room'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveShelf(shelf === 'saved' ? 'reading' : 'saved')}
              className="inline-flex items-center gap-2 rounded-md border border-[#D8CEC0] dark:border-[#3D332C] px-5 py-2.5 text-sm font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#6B4423] dark:hover:border-[#C89F5C] transition-colors cursor-pointer"
            >
              <Bookmark className={`h-4 w-4 ${shelf ? 'fill-current text-[#6B4423] dark:text-[#C89F5C]' : ''}`} />
              <span>
                {shelf === 'completed' ? 'Completed' : shelf === 'reading' ? 'Reading' : shelf === 'saved' ? 'Saved' : 'Save to Library'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setReportOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#7C7064] hover:text-[#7A3528] cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Report</span>
            </button>
          </div>

          {reportSent && (
            <p className="text-xs text-[#6B4423] dark:text-[#D4AE6A]">
              Report submitted to administrators. Thank you for helping keep InkRoute Africa respectful.
            </p>
          )}
          {reportOpen && (
            <form onSubmit={handleReport} className="max-w-md space-y-2 border border-[#E5DDD0] dark:border-[#332B25] rounded-md p-4 bg-[#FFFFFF] dark:bg-[#1E1916]">
              <textarea
                rows={2}
                required
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe the issue with this publication..."
                className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs focus:outline-none"
              />
              <div className="flex gap-2">
                <button type="submit" className="rounded bg-[#6B4423] px-3 py-1.5 text-xs font-medium text-white cursor-pointer">
                  Submit Report
                </button>
                <button type="button" onClick={() => setReportOpen(false)} className="px-3 py-1.5 text-xs text-[#7C7064] cursor-pointer">
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Chapters + Author */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 py-12 border-b border-[#E5DDD0] dark:border-[#2C2520]">
        <div className="lg:col-span-8">
          <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
            Table of Contents
          </h2>
          <div className="divide-y divide-[#E5DDD0] dark:divide-[#2C2520] border-t border-b border-[#E5DDD0] dark:border-[#2C2520]">
            {chapters.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onStartReading(book.id, ch.chapterNumber)}
                className="flex w-full items-center justify-between py-4 text-left hover:bg-[#F4EFE6]/60 dark:hover:bg-[#1E1916] px-2 -mx-2 rounded transition-colors cursor-pointer"
              >
                <div>
                  <span className="text-xs text-[#7C7064] dark:text-[#988B7F] tabular-nums mr-3">
                    {String(ch.chapterNumber).padStart(2, '0')}
                  </span>
                  <span className="font-reading text-base text-[#1F1A17] dark:text-[#F2ECE3]">
                    {ch.title}
                  </span>
                </div>
                <span className="text-xs text-[#7C7064] dark:text-[#988B7F] tabular-nums shrink-0 ml-4">
                  {ch.wordCount.toLocaleString()} words
                </span>
              </button>
            ))}
          </div>
        </div>

        {author && (
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
              About the Author
            </h2>
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#EFE8DC] dark:bg-[#2A221D] font-display text-sm font-semibold text-[#6B4423] dark:text-[#D4AE6A]">
                  {author.displayName.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                </div>
                <div>
                  <p className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">{author.displayName}</p>
                  <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">{author.country || 'Africa'}</p>
                </div>
              </div>
              <p className="font-reading text-sm leading-relaxed text-[#5C5248] dark:text-[#C6BAB0]">
                {author.bio || 'Independent African writer publishing on InkRoute Africa.'}
              </p>
              <button
                type="button"
                onClick={() => onOpenAuthor(author.id)}
                className="text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
              >
                Visit author profile
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Reviews */}
      <div className="py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
              Reader Reviews ({reviews.length})
            </h2>
            {reviews.length === 0 ? (
              <p className="font-reading text-sm text-[#7C7064] dark:text-[#988B7F]">
                Be the first reader to share reflections on this edition.
              </p>
            ) : (
              <div className="space-y-6 divide-y divide-[#E5DDD0] dark:divide-[#2C2520]">
                {reviews.map((r) => (
                  <div key={r.id} className="pt-5 first:pt-0">
                    <div className="flex items-center justify-between text-xs text-[#7C7064] dark:text-[#988B7F]">
                      <span className="font-semibold text-[#1F1A17] dark:text-[#F2ECE3]">{r.userName}</span>
                      <span className="tabular-nums">{new Date(r.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-3.5 w-3.5 ${
                            idx < r.rating ? 'fill-[#A67C37] text-[#A67C37]' : 'text-[#D8CEC0] dark:text-[#3D332C]'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-2 font-reading text-sm leading-relaxed text-[#4A4139] dark:text-[#D2C7BC]">
                      {r.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <h3 className="font-display text-xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-4">
              Write a Review
            </h3>
            <form onSubmit={handleSubmitReview} className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-4">
              <div>
                <p className="text-xs text-[#7C7064] dark:text-[#988B7F] mb-2">Rating</p>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      className="p-1 cursor-pointer"
                      aria-label={`Rate ${n} stars`}
                    >
                      <Star
                        className={`h-5 w-5 ${
                          n <= rating ? 'fill-[#A67C37] text-[#A67C37]' : 'text-[#D8CEC0] dark:text-[#3D332C]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={4}
                required
                value={reviewBody}
                onChange={(e) => setReviewBody(e.target.value)}
                placeholder="Share what resonated with you in this book..."
                className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2.5 text-sm text-[#1F1A17] dark:text-[#F2ECE3] focus:border-[#6B4423] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={savingReview}
                  className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {savingReview ? 'Saving...' : 'Publish Review'}
                </button>
                {reviewNotice && (
                  <span className="text-xs text-[#6B4423] dark:text-[#D4AE6A]">{reviewNotice}</span>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
