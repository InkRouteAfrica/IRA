import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Award, Star } from 'lucide-react';
import { authFetch, optionalAuthFetch } from '../lib/firebase.ts';
import type { AuthorProfile, UserProfile } from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface AuthorsViewProps {
  authors: AuthorProfile[];
  selectedAuthorId?: number | null;
  user: UserProfile | null;
  onSelectAuthor: (id: number | null) => void;
  onOpenBook: (bookId: number) => void;
  onRequireAuth: () => void;
  onRefreshAuthors: () => void;
}

export function AuthorsView({
  authors,
  selectedAuthorId,
  user,
  onSelectAuthor,
  onOpenBook,
  onRequireAuth,
  onRefreshAuthors,
}: AuthorsViewProps) {
  const [detail, setDetail] = useState<AuthorProfile | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAuthorDetail = useCallback(async (id: number) => {
    setLoading(true);
    try {
      const res = await optionalAuthFetch(`/api/authors/${id}`);
      const data = await res.json();
      if (res.ok) setDetail(data.author);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedAuthorId) {
      loadAuthorDetail(selectedAuthorId);
    } else {
      setDetail(null);
    }
  }, [selectedAuthorId, loadAuthorDetail]);

  const handleToggleFollow = async (authorId: number) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const res = await authFetch(`/api/authors/${authorId}/follow`, { method: 'POST' });
    if (res.ok) {
      await loadAuthorDetail(authorId);
      onRefreshAuthors();
    }
  };

  if (selectedAuthorId && detail) {
    const initials = detail.displayName.split(' ').map((n) => n[0]).join('').slice(0, 2);
    return (
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10">
        <button
          type="button"
          onClick={() => onSelectAuthor(null)}
          className="inline-flex items-center gap-2 text-xs text-[#7C7064] hover:text-[#1F1A17] mb-8 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>All Authors</span>
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#E5DDD0] dark:border-[#2C2520]">
          <div className="md:col-span-3 flex flex-col items-center md:items-start">
            {detail.avatarUrl ? (
              <img
                src={detail.avatarUrl}
                alt={detail.displayName}
                referrerPolicy="no-referrer"
                className="h-32 w-32 rounded-full object-cover border border-[#E5DDD0] dark:border-[#332B25]"
              />
            ) : (
              <div className="flex h-32 w-32 items-center justify-center rounded-full bg-[#EFE8DC] dark:bg-[#2A221D] font-display text-3xl text-[#6B4423] dark:text-[#D4AE6A]">
                {initials}
              </div>
            )}
            <button
              type="button"
              onClick={() => handleToggleFollow(detail.id)}
              className={`mt-5 w-full max-w-[160px] rounded-md px-4 py-2 text-xs font-semibold cursor-pointer ${
                detail.isFollowing
                  ? 'border border-[#6B4423] text-[#6B4423] dark:border-[#C89F5C] dark:text-[#D4AE6A]'
                  : 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
              }`}
            >
              {detail.isFollowing ? 'Following' : 'Follow Author'}
            </button>
          </div>

          <div className="md:col-span-9 space-y-4">
            <p className="text-xs text-[#7C7064]">
              {detail.country || 'Africa'} · {detail.bookCount} published · {detail.followerCount} followers
            </p>
            <h1 className="font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
              {detail.displayName}
            </h1>
            <p className="font-reading text-base leading-relaxed text-[#4A4139] dark:text-[#D2C7BC] max-w-2xl">
              {detail.bio}
            </p>
            {detail.genres?.length > 0 && (
              <p className="text-xs text-[#7C7064]">
                Genres: <span className="text-[#1F1A17] dark:text-[#F2ECE3]">{detail.genres.join(' · ')}</span>
              </p>
            )}
            {(detail.awards?.length > 0 || detail.achievements?.length > 0) && (
              <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {detail.awards?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#7C7064] mb-1">Awards</p>
                    <ul className="space-y-1 text-sm text-[#4A4139] dark:text-[#D2C7BC]">
                      {detail.awards.map((a) => (
                        <li key={a} className="flex items-center gap-1.5">
                          <Award className="h-3.5 w-3.5 text-[#A67C37] shrink-0" />
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {detail.achievements?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#7C7064] mb-1">Achievements</p>
                    <ul className="space-y-1 text-sm text-[#4A4139] dark:text-[#D2C7BC]">
                      {detail.achievements.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <section className="py-12 border-b border-[#E5DDD0] dark:border-[#2C2520]">
          <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
            Published Works
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
            {(detail.books || []).map((book) => (
              <button
                key={book.id}
                type="button"
                onClick={() => onOpenBook(book.id)}
                className="text-left group cursor-pointer"
              >
                <BookCover
                  title={book.title}
                  authorName={detail.displayName}
                  coverUrl={book.coverUrl}
                  coverTheme={book.coverTheme}
                  genre={book.genre}
                />
                <h3 className="mt-3 font-display text-base text-[#1F1A17] dark:text-[#F2ECE3] group-hover:text-[#6B4423] dark:group-hover:text-[#C89F5C]">
                  {book.title}
                </h3>
                <p className="text-xs text-[#7C7064]">{book.genre}</p>
              </button>
            ))}
          </div>
        </section>

        {detail.recentReviews && detail.recentReviews.length > 0 && (
          <section className="py-12">
            <h2 className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] mb-6">
              Reader Reflections
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {detail.recentReviews.map((r) => (
                <div key={r.id} className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5">
                  <div className="flex items-center justify-between text-xs text-[#7C7064]">
                    <span className="font-semibold text-[#1F1A17] dark:text-[#F2ECE3]">{r.userName}</span>
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3 w-3 fill-[#A67C37] text-[#A67C37]" />
                      {r.rating}/5
                    </span>
                  </div>
                  <p className="mt-2 font-reading text-sm text-[#4A4139] dark:text-[#D2C7BC]">{r.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Literary Directory
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          African Authors
        </h1>
        <p className="mt-2 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
          Discover novelists, poets, historians, and essayists publishing across the InkRoute Africa ecosystem.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-[#7C7064]">Loading author profile...</p>
      ) : authors.length === 0 ? (
        <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] px-6 py-14 text-center">
          <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
            No author profiles yet
          </p>
          <p className="mt-2 font-reading text-sm text-[#7C7064] dark:text-[#988B7F]">
            Registered writers will appear here once they create profiles and publish works.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {authors.map((a) => {
            const initials = a.displayName.split(' ').map((n) => n[0]).join('').slice(0, 2);
            return (
              <div
                key={a.id}
                className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex items-center gap-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#EFE8DC] dark:bg-[#2A221D] font-display text-lg text-[#6B4423] dark:text-[#D4AE6A] shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3] truncate">{a.displayName}</h2>
                      <p className="text-xs text-[#7C7064]">
                        {a.country || 'Africa'} · {a.bookCount} published · {a.followerCount} followers
                      </p>
                    </div>
                  </div>
                  <p className="mt-4 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-3">
                    {a.bio}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectAuthor(a.id)}
                  className="self-start text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                >
                  View Profile & Works
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
