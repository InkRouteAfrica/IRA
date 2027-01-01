import { useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { GENRES, type AppView, type AuthorProfile, type BookSummary, type CompetitionItem } from '../types.ts';
import { BookCover } from './BookCover.tsx';
import { FeaturedCarousel } from './FeaturedCarousel.tsx';

interface HomeViewProps {
  books: BookSummary[];
  authors: AuthorProfile[];
  competitions: CompetitionItem[];
  onNavigate: (view: AppView) => void;
  onSearch: (query: string) => void;
  onFilterGenre: (genre: string) => void;
  onOpenBook: (bookId: number) => void;
  onStartReading: (bookId: number) => void;
  onOpenAuthor: (authorId: number) => void;
  onStartPublishing: () => void;
}

export function HomeView({
  books,
  authors,
  competitions,
  onNavigate,
  onSearch,
  onFilterGenre,
  onOpenBook,
  onStartReading,
  onOpenAuthor,
  onStartPublishing,
}: HomeViewProps) {
  const [heroQuery, setHeroQuery] = useState('');

  const featuredBooks = books.filter((b) => b.isFeatured);
  const recentBooks = [...books]
    .sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt))
    .slice(0, 4);
  const trendingBooks = [...books].sort((a, b) => b.readCount - a.readCount).slice(0, 4);
  const featuredAuthors = authors.slice(0, 4);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(heroQuery.trim());
  };

  return (
    <div>
      {/* Editorial Hero Split */}
      <section className="border-b border-[#E5DDD0] dark:border-[#2C2520]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
                Continental Digital Press & Library
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-medium leading-[1.08] text-[#1F1A17] dark:text-[#F2ECE3] text-balance">
                Where African stories are published, read, and remembered.
              </h1>
              <p className="font-reading text-lg leading-relaxed text-[#5C5248] dark:text-[#C6BAB0] max-w-xl">
                InkRoute Africa unites readers, independent writers, literary judges, and publishing houses inside a calm digital reading room built for long-form literature.
              </p>

              {/* Live Search */}
              <form onSubmit={handleHeroSearch} className="flex max-w-lg items-center border border-[#D8CEC0] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] rounded-md overflow-hidden focus-within:border-[#6B4423] dark:focus-within:border-[#C89F5C] transition-colors">
                <Search className="ml-3.5 h-4 w-4 text-[#7C7064] shrink-0" />
                <input
                  type="text"
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder="Search books, authors, or genres..."
                  className="w-full bg-transparent px-3 py-3 text-sm text-[#1F1A17] dark:text-[#F2ECE3] placeholder:text-[#94887C] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-3 text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] border-l border-[#E5DDD0] dark:border-[#332B25] whitespace-nowrap cursor-pointer"
                >
                  Search
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('discover')}
                  className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-5 py-2.5 text-sm font-medium text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Explore Catalog</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onStartPublishing}
                  className="rounded-md border border-[#D8CEC0] dark:border-[#3D332C] px-5 py-2.5 text-sm font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#6B4423] dark:hover:border-[#C89F5C] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Publish a Manuscript
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 relative min-h-[300px] lg:min-h-[430px] overflow-hidden rounded-md bg-[#EDE6DA] dark:bg-[#231D19]">
              <img
                src="/src/assets/images/hero_african_library_1798799655824.jpg"
                alt="Sunlit contemporary African literary library reading room"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A1410]/40 via-transparent to-transparent" />
            </div>
          </div>

          {/* Editorial Metrics Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-[#E5DDD0] dark:border-[#2C2520] pt-8">
            <div>
              <p className="font-display text-2xl sm:text-3xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">
                {books.length}
              </p>
              <p className="mt-1 text-xs text-[#7C7064] dark:text-[#988B7F]">Published Digital Editions</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">
                {authors.length}
              </p>
              <p className="mt-1 text-xs text-[#7C7064] dark:text-[#988B7F]">Featured African Writers</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">
                {books.reduce((sum, b) => sum + b.readCount, 0).toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[#7C7064] dark:text-[#988B7F]">Cumulative Reading Visits</p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">
                {competitions.length}
              </p>
              <p className="mt-1 text-xs text-[#7C7064] dark:text-[#988B7F]">Active Literary Prizes</p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 3D Featured Books Carousel */}
      <FeaturedCarousel
        books={featuredBooks.length > 0 ? featuredBooks : books.slice(0, 5)}
        onOpenBook={onOpenBook}
        onStartReading={onStartReading}
      />

      {/* Genre Exploration Rail */}
      <section className="py-12 border-b border-[#E5DDD0] dark:border-[#2C2520] bg-[#F4EFE6]/60 dark:bg-[#191512]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display text-xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
              Browse by Literary Form
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="text-xs font-medium text-[#6B4423] dark:text-[#C89F5C] hover:underline cursor-pointer"
            >
              View full catalog
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {GENRES.slice(0, 8).map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => onFilterGenre(genre)}
                className="rounded-md border border-[#DCD2C4] dark:border-[#362E28] bg-[#FAF7F2] dark:bg-[#231D19] px-3.5 py-2 text-xs font-medium text-[#4A4139] dark:text-[#D2C7BC] hover:border-[#6B4423] dark:hover:border-[#C89F5C] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3] transition-colors cursor-pointer whitespace-nowrap"
              >
                {genre}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Popular & Trending */}
      <section className="py-16 border-b border-[#E5DDD0] dark:border-[#2C2520]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between mb-10">
            <div>
              <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
                Most Read
              </p>
              <h2 className="mt-1 font-display text-3xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                Popular & Trending
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="text-sm font-medium text-[#6B4423] dark:text-[#C89F5C] hover:underline cursor-pointer whitespace-nowrap"
            >
              See all
            </button>
          </div>

          {trendingBooks.length === 0 ? (
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] px-6 py-12 text-center">
              <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
                The catalog is ready for its first editions
              </p>
              <p className="mt-2 font-reading text-sm text-[#5C5248] dark:text-[#C6BAB0] max-w-md mx-auto">
                Publish a manuscript from the Writer Workspace and approve it from the Admin Control Centre to feature books here.
              </p>
              <button
                type="button"
                onClick={onStartPublishing}
                className="mt-5 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-5 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer"
              >
                Publish a Manuscript
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
              {trendingBooks.map((book) => (
                <article key={book.id} className="group flex flex-col">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    className="text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6B4423]"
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
                      {book.genre} · {book.readCount.toLocaleString()} reads
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenBook(book.id)}
                      className="mt-1 text-left font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:text-[#6B4423] dark:hover:text-[#C89F5C] transition-colors cursor-pointer"
                    >
                      {book.title}
                    </button>
                    <p className="text-sm text-[#5C5248] dark:text-[#C6BAB0]">{book.authorName}</p>
                    <p className="mt-2 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-2 flex-1">
                      {book.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => onStartReading(book.id)}
                      className="mt-3 self-start text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                    >
                      Read now
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recently Published + Recommended */}
      <section className="py-16 border-b border-[#E5DDD0] dark:border-[#2C2520]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-7">
              <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
                New Arrivals
              </p>
              <h2 className="mt-1 mb-6 font-display text-3xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                Recently Published
              </h2>
              {recentBooks.length === 0 ? (
                <div className="border-t border-b border-[#E5DDD0] dark:border-[#2C2520] py-10 text-sm text-[#7C7064] dark:text-[#988B7F]">
                  No books have been published yet.
                </div>
              ) : (
                <div className="divide-y divide-[#E5DDD0] dark:divide-[#2C2520] border-t border-b border-[#E5DDD0] dark:border-[#2C2520]">
                  {recentBooks.map((book) => (
                    <div key={book.id} className="flex gap-5 py-5 items-start">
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
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">
                          {book.genre} · {book.wordCount.toLocaleString()} words
                          {book.ratingCount > 0 ? ` · ${book.ratingAvg.toFixed(1)}/5` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenBook(book.id)}
                          className="mt-1 font-display text-xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:text-[#6B4423] dark:hover:text-[#C89F5C] transition-colors text-left cursor-pointer"
                        >
                          {book.title}
                        </button>
                        <p className="text-sm text-[#5C5248] dark:text-[#C6BAB0]">{book.authorName}</p>
                        <p className="mt-2 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-2">
                          {book.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
                Literary Prizes
              </p>
              <h2 className="mt-1 mb-6 font-display text-3xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                Upcoming Competitions
              </h2>
              {competitions.length === 0 ? (
                <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 text-sm text-[#7C7064] dark:text-[#988B7F]">
                  No competitions are currently scheduled. Administrators can launch new competitions from the Admin Control Centre.
                </div>
              ) : (
                <div className="space-y-6">
                  {competitions.slice(0, 3).map((comp) => (
                    <div
                      key={comp.id}
                      className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6"
                    >
                      <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">
                        {comp.category} · {comp.status === 'open' ? 'Open for submissions' : comp.status === 'judging' ? 'Under judging' : 'Completed'}
                      </p>
                      <h3 className="mt-1.5 font-display text-xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                        {comp.title}
                      </h3>
                      <p className="mt-2 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-2">
                        {comp.description}
                      </p>
                      <div className="mt-4 flex items-center justify-between text-xs text-[#7C7064] dark:text-[#988B7F]">
                        <span>Deadline: {new Date(comp.deadline).toLocaleDateString()}</span>
                        <button
                          type="button"
                          onClick={() => onNavigate('competitions')}
                          className="font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                        >
                          View details
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Featured African Authors */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between mb-10">
            <div>
              <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
                Voices Across the Continent
              </p>
              <h2 className="mt-1 font-display text-3xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                Featured Authors
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('authors')}
              className="text-sm font-medium text-[#6B4423] dark:text-[#C89F5C] hover:underline cursor-pointer whitespace-nowrap"
            >
              Meet all authors
            </button>
          </div>

          {featuredAuthors.length === 0 ? (
            <div className="border-t border-[#E5DDD0] dark:border-[#332B25] pt-6 text-sm text-[#7C7064] dark:text-[#988B7F]">
              Authors will appear here as writers join and publish on InkRoute Africa.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {featuredAuthors.map((author) => {
              const initials = author.displayName
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2);
              return (
                <button
                  key={author.id}
                  type="button"
                  onClick={() => onOpenAuthor(author.id)}
                  className="text-left border-t border-[#E5DDD0] dark:border-[#332B25] pt-5 group cursor-pointer"
                >
                  <div className="flex items-center gap-3.5">
                    {author.avatarUrl ? (
                      <img
                        src={author.avatarUrl}
                        alt={author.displayName}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-full object-cover border border-[#E5DDD0] dark:border-[#332B25]"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EFE8DC] dark:bg-[#2A221D] font-display text-sm font-semibold text-[#6B4423] dark:text-[#D4AE6A]">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3] group-hover:text-[#6B4423] dark:group-hover:text-[#C89F5C] truncate">
                        {author.displayName}
                      </h3>
                      <p className="text-xs text-[#7C7064] dark:text-[#988B7F]">
                        {author.country || 'Africa'} · {author.bookCount} {author.bookCount === 1 ? 'book' : 'books'}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-3">
                    {author.bio}
                  </p>
                </button>
              );
            })}
          </div>
          )}
        </div>
      </section>
    </div>
  );
}
