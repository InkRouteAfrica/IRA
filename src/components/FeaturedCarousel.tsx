import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';
import type { BookSummary } from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface FeaturedCarouselProps {
  books: BookSummary[];
  onOpenBook: (bookId: number) => void;
  onStartReading: (bookId: number) => void;
}

export function FeaturedCarousel({ books, onOpenBook, onStartReading }: FeaturedCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (books.length > 0 && activeIndex >= books.length) {
      setActiveIndex(0);
    }
  }, [books.length, activeIndex]);

  if (books.length === 0) return null;

  const prev = () => setActiveIndex((i) => (i - 1 + books.length) % books.length);
  const next = () => setActiveIndex((i) => (i + 1) % books.length);
  const activeBook = books[activeIndex];

  return (
    <section className="py-16 lg:py-20 border-b border-[#E5DDD0] dark:border-[#2C2520]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
              Curated Shelf
            </p>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] text-balance">
              Featured Editions
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-[#7C7064] dark:text-[#988B7F] tabular-nums mr-1">
              {String(activeIndex + 1).padStart(2, '0')} / {String(books.length).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={prev}
              aria-label="Previous featured book"
              className="flex h-10 w-10 items-center justify-center rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#231D19] text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#6B4423] dark:hover:border-[#C89F5C] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next featured book"
              className="flex h-10 w-10 items-center justify-center rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#231D19] text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#6B4423] dark:hover:border-[#C89F5C] transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* 3D Perspective Stage */}
          <div className="lg:col-span-7 relative h-[360px] sm:h-[420px] flex items-center justify-center book-3d-stage overflow-hidden">
            {books.map((book, idx) => {
              let offset = idx - activeIndex;
              if (offset > books.length / 2) offset -= books.length;
              if (offset < -books.length / 2) offset += books.length;

              const abs = Math.abs(offset);
              const isVisible = abs <= 2;
              const translateX = offset * 145;
              const translateZ = -abs * 140;
              const rotateY = offset * -24;
              const scale = abs === 0 ? 1 : abs === 1 ? 0.84 : 0.68;
              const opacity = !isVisible ? 0 : abs === 0 ? 1 : abs === 1 ? 0.85 : 0.45;
              const zIndex = 30 - abs * 10;

              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => (offset === 0 ? onOpenBook(book.id) : setActiveIndex(idx))}
                  aria-label={`View ${book.title}`}
                  style={{
                    transform: `translate3d(${translateX}px, 0, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                    opacity,
                    zIndex,
                    transition: 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1), opacity 320ms ease',
                  }}
                  className="absolute w-[195px] sm:w-[235px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6B4423]"
                >
                  <BookCover
                    title={book.title}
                    authorName={book.authorName}
                    coverUrl={book.coverUrl}
                    coverTheme={book.coverTheme}
                    genre={book.genre}
                  />
                </button>
              );
            })}
          </div>

          {/* Active Book Editorial Spotlight */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C7064] dark:text-[#988B7F]">
              <span>{activeBook.genre}</span>
              <span aria-hidden="true">·</span>
              <span>{activeBook.language}</span>
              {activeBook.ratingCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-[#6B4423] dark:text-[#D4AE6A] font-medium">
                    {activeBook.ratingAvg.toFixed(1)} / 5 ({activeBook.ratingCount})
                  </span>
                </>
              )}
            </div>

            <div>
              <h3 className="font-display text-3xl sm:text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] text-balance leading-tight">
                {activeBook.title}
              </h3>
              {activeBook.subtitle && (
                <p className="mt-1 font-reading italic text-base text-[#5C5248] dark:text-[#C6BAB0]">
                  {activeBook.subtitle}
                </p>
              )}
              <p className="mt-3 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
                By <span className="font-medium text-[#1F1A17] dark:text-[#F2ECE3]">{activeBook.authorName}</span>
                {activeBook.authorCountry ? ` · ${activeBook.authorCountry}` : ''}
              </p>
            </div>

            <p className="font-reading text-base leading-relaxed text-[#4A4139] dark:text-[#D2C7BC] max-w-prose">
              {activeBook.description}
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onStartReading(activeBook.id)}
                className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-5 py-2.5 text-sm font-medium text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="h-4 w-4" />
                <span>Open Reading Room</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenBook(activeBook.id)}
                className="rounded-md border border-[#D8CEC0] dark:border-[#3D332C] px-5 py-2.5 text-sm font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#6B4423] dark:hover:border-[#C89F5C] transition-colors cursor-pointer whitespace-nowrap"
              >
                Book Details
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
