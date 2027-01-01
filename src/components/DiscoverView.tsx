import { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { GENRES, type BookSummary } from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface DiscoverViewProps {
  books: BookSummary[];
  initialQuery?: string;
  initialGenre?: string;
  onOpenBook: (bookId: number) => void;
  onStartReading: (bookId: number) => void;
}

export function DiscoverView({
  books,
  initialQuery = '',
  initialGenre = 'All',
  onOpenBook,
  onStartReading,
}: DiscoverViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [genre, setGenre] = useState(initialGenre);
  const [sort, setSort] = useState<'popular' | 'newest' | 'rated' | 'title'>('popular');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = books.filter((b) => {
      if (genre !== 'All' && b.genre !== genre) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.authorName.toLowerCase().includes(q) ||
        b.genre.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q)
      );
    });

    if (sort === 'newest') {
      list.sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt));
    } else if (sort === 'rated') {
      list.sort((a, b) => b.ratingAvg - a.ratingAvg);
    } else if (sort === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => b.readCount - a.readCount);
    }
    return list;
  }, [books, query, genre, sort]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Digital Archive
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          Discover Books
        </h1>
        <p className="mt-2 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
          Explore published African novels, historical fiction, poetry collections, and essays formatted for the InkRoute Reading Room.
        </p>
      </div>

      {/* Search & Controls */}
      <div className="flex flex-col md:flex-row gap-4 md:items-center justify-between border-t border-b border-[#E5DDD0] dark:border-[#2C2520] py-4 mb-8">
        <div className="flex items-center border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] rounded-md px-3 flex-1 max-w-md">
          <Search className="h-4 w-4 text-[#7C7064] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, author, or keyword..."
            className="w-full bg-transparent px-2.5 py-2.5 text-sm text-[#1F1A17] dark:text-[#F2ECE3] placeholder:text-[#94887C] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs text-[#7C7064] dark:text-[#988B7F]" htmlFor="discover-sort">
            Sort by
          </label>
          <select
            id="discover-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-xs font-medium text-[#1F1A17] dark:text-[#F2ECE3] focus:outline-none"
          >
            <option value="popular">Most Popular</option>
            <option value="newest">Recently Published</option>
            <option value="rated">Highest Rated</option>
            <option value="title">Title (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Genre Buttons */}
      <div className="flex flex-wrap gap-2 mb-10">
        {['All', ...GENRES].map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGenre(g)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              genre === g
                ? 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
                : 'border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] text-[#5C5248] dark:text-[#C6BAB0] hover:border-[#6B4423] dark:hover:border-[#C89F5C]'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="py-20 text-center border border-[#E5DDD0] dark:border-[#332B25] rounded-md bg-[#FFFFFF] dark:bg-[#1E1916]">
          <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
            No matching editions found
          </p>
          <p className="mt-2 text-sm text-[#7C7064] dark:text-[#988B7F]">
            Try broadening your search terms or selecting another genre.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-8">
          {filtered.map((book) => (
            <article key={book.id} className="group flex flex-col">
              <button
                type="button"
                onClick={() => onOpenBook(book.id)}
                className="cursor-pointer text-left"
              >
                <BookCover
                  title={book.title}
                  authorName={book.authorName}
                  coverUrl={book.coverUrl}
                  coverTheme={book.coverTheme}
                  genre={book.genre}
                  className="transition-transform duration-300 group-hover:-translate-y-1"
                />
              </button>
              <div className="mt-4 flex flex-col flex-1">
                <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">
                  {book.genre}
                  {book.ratingCount > 0 ? ` · ${book.ratingAvg.toFixed(1)}/5` : ''}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenBook(book.id)}
                  className="mt-1 text-left font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:text-[#6B4423] dark:hover:text-[#C89F5C] cursor-pointer"
                >
                  {book.title}
                </button>
                <p className="text-sm text-[#5C5248] dark:text-[#C6BAB0]">{book.authorName}</p>
                <p className="mt-2 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-2 flex-1">
                  {book.description}
                </p>
                <div className="mt-3 flex items-center gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() => onStartReading(book.id)}
                    className="font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                  >
                    Read
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    className="text-[#7C7064] dark:text-[#988B7F] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3] cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
