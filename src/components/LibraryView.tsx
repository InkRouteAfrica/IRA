import { useState, useEffect, useCallback } from 'react';
import { BookOpen, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  AuthorProfile,
  BookmarkItem,
  BookSummary,
  HighlightItem,
  ReadingProgressItem,
  UserProfile,
} from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface LibraryViewProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onOpenBook: (bookId: number) => void;
  onStartReading: (bookId: number, chapterNumber?: number) => void;
  onOpenAuthor: (authorId: number) => void;
}

export function LibraryView({
  user,
  onRequireAuth,
  onOpenBook,
  onStartReading,
  onOpenAuthor,
}: LibraryViewProps) {
  const [tab, setTab] = useState<'reading' | 'saved' | 'completed' | 'bookmarks' | 'notes' | 'authors'>('reading');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<ReadingProgressItem[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [favAuthors, setFavAuthors] = useState<AuthorProfile[]>([]);
  const [recommendations, setRecommendations] = useState<BookSummary[]>([]);

  const loadLibrary = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await authFetch('/api/library');
      const data = await res.json();
      if (res.ok) {
        setItems(data.items || []);
        setBookmarks(data.bookmarks || []);
        setHighlights(data.highlights || []);
        setFavAuthors(data.favouriteAuthors || []);
        setRecommendations(data.recommendations || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const removeFromLibrary = async (bookId: number) => {
    const res = await authFetch(`/api/reading-list/${bookId}`, { method: 'DELETE' });
    if (res.ok) setItems((prev) => prev.filter((i) => i.bookId !== bookId));
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-24 text-center">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Personal Library
        </p>
        <h1 className="mt-2 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          Keep your reading shelf in sync.
        </h1>
        <p className="mt-3 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
          Sign in to save books, resume your exact chapter position across devices, manage bookmarks, and store private reading notes.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-8 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-6 py-2.5 text-sm font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] transition-colors cursor-pointer"
        >
          Sign In to Open Library
        </button>
      </div>
    );
  }

  const shelfItems = items.filter((i) => i.shelf === tab);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Personal Shelf
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          My Library
        </h1>
      </div>

      {/* Clean Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DDD0] dark:border-[#2C2520] pb-4 mb-10">
        {([
          { id: 'reading', label: 'Currently Reading' },
          { id: 'saved', label: 'Saved Books' },
          { id: 'completed', label: 'Completed' },
          { id: 'bookmarks', label: 'Bookmarks' },
          { id: 'notes', label: 'Highlights & Notes' },
          { id: 'authors', label: 'Favourite Authors' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
                : 'text-[#5C5248] dark:text-[#C6BAB0] hover:bg-[#EFE8DC] dark:hover:bg-[#231D19]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="text-sm text-[#7C7064]">Loading your library...</p>
      ) : (
        <>
          {(tab === 'reading' || tab === 'saved' || tab === 'completed') && (
            shelfItems.length === 0 ? (
              <div className="py-14 text-center border border-[#E5DDD0] dark:border-[#332B25] rounded-md bg-[#FFFFFF] dark:bg-[#1E1916]">
                <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
                  This shelf is quiet for now
                </p>
                <p className="mt-1 text-sm text-[#7C7064] dark:text-[#988B7F]">
                  Explore recommendations below to begin your next read.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {shelfItems.map((entry) => {
                  const book = entry.book;
                  if (!book) return null;
                  return (
                    <div
                      key={entry.id}
                      className="flex gap-4 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-4"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenBook(book.id)}
                        className="w-20 shrink-0 cursor-pointer"
                      >
                        <BookCover
                          title={book.title}
                          authorName={book.authorName}
                          coverUrl={book.coverUrl}
                          coverTheme={book.coverTheme}
                          compact
                        />
                      </button>
                      <div className="min-w-0 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">{book.genre}</p>
                          <h3 className="font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3] truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-[#5C5248] dark:text-[#C6BAB0]">{book.authorName}</p>
                          <div className="mt-3">
                            <div className="h-1.5 w-full rounded bg-[#EFE8DC] dark:bg-[#2E2621] overflow-hidden">
                              <div
                                className="h-full bg-[#A67C37]"
                                style={{ width: `${entry.progressPercent}%` }}
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-[#7C7064] tabular-nums">
                              Ch. {entry.currentChapterNumber} · {entry.progressPercent}% complete
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => onStartReading(book.id, entry.currentChapterNumber)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                            <span>Resume</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromLibrary(book.id)}
                            aria-label="Remove from library"
                            className="text-[#7C7064] hover:text-[#7A3528] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {tab === 'bookmarks' && (
            <div className="space-y-3">
              {bookmarks.length === 0 ? (
                <p className="text-sm text-[#7C7064]">No saved bookmarks yet.</p>
              ) : (
                bookmarks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] px-5 py-4"
                  >
                    <div>
                      <p className="font-display text-base text-[#1F1A17] dark:text-[#F2ECE3]">{b.bookTitle}</p>
                      <p className="text-xs text-[#7C7064]">
                        Chapter {b.chapterNumber}: {b.chapterTitle} · {b.label}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onStartReading(b.bookId, b.chapterNumber)}
                      className="text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'notes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {highlights.length === 0 ? (
                <p className="text-sm text-[#7C7064]">No highlights or private reading notes yet.</p>
              ) : (
                highlights.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-2"
                  >
                    <p className="text-xs text-[#7C7064]">
                      {h.bookTitle} · Chapter {h.chapterNumber}
                    </p>
                    <blockquote className="font-reading italic text-sm text-[#1F1A17] dark:text-[#F2ECE3]">
                      “{h.selectedText}”
                    </blockquote>
                    {h.note && <p className="text-xs text-[#5C5248] dark:text-[#C6BAB0]">{h.note}</p>}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'authors' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {favAuthors.length === 0 ? (
                <p className="text-sm text-[#7C7064]">You are not following any authors yet.</p>
              ) : (
                favAuthors.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpenAuthor(a.id)}
                    className="text-left rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 hover:border-[#6B4423] cursor-pointer"
                  >
                    <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">{a.displayName}</h3>
                    <p className="text-xs text-[#7C7064]">{a.country || 'Africa'} · {a.bookCount} published</p>
                    <p className="mt-2 font-reading text-xs text-[#5C5248] dark:text-[#B5A99E] line-clamp-2">{a.bio}</p>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Personal Recommendations */}
          {recommendations.length > 0 && (
            <section className="mt-16 pt-12 border-t border-[#E5DDD0] dark:border-[#2C2520]">
              <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
                Recommended for You
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                {recommendations.map((book) => (
                  <button
                    key={book.id}
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    className="text-left group cursor-pointer"
                  >
                    <BookCover
                      title={book.title}
                      authorName={book.authorName}
                      coverUrl={book.coverUrl}
                      coverTheme={book.coverTheme}
                      genre={book.genre}
                    />
                    <h3 className="mt-3 font-display text-base text-[#1F1A17] dark:text-[#F2ECE3] group-hover:text-[#6B4423] dark:group-hover:text-[#C89F5C]">
                      {book.title}
                    </h3>
                    <p className="text-xs text-[#7C7064]">{book.authorName}</p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
