import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { COVER_THEMES } from '../types.ts';

interface BookCoverProps {
  title: string;
  authorName: string;
  coverUrl?: string | null;
  coverTheme?: string;
  genre?: string;
  className?: string;
  compact?: boolean;
  onImageError?: () => void;
}

export function BookCover({
  title,
  authorName,
  coverUrl,
  coverTheme = 'walnut',
  genre,
  className = '',
  compact = false,
  onImageError,
}: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [coverUrl]);

  const theme = COVER_THEMES[coverTheme] ?? COVER_THEMES.walnut;
  const showImage = Boolean(coverUrl) && !imgFailed;

  return (
    <div
      className={`relative aspect-[3/4] overflow-hidden rounded-[3px] book-spine-shadow select-none ${className}`}
    >
      {showImage ? (
        <>
          <img
            src={coverUrl!}
            alt={`${title} by ${authorName}`}
            referrerPolicy="no-referrer"
            onError={() => {
              setImgFailed(true);
              onImageError?.();
            }}
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A1410]/85 via-[#1A1410]/18 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3.5 sm:p-4 text-[#FAF7F2]">
            {!compact && genre && (
              <p className="text-[10px] tracking-[0.16em] uppercase text-[#E9D7B3] mb-1 truncate">
                {genre}
              </p>
            )}
            <h4
              className={`font-display leading-[1.15] text-balance ${
                compact ? 'text-sm' : 'text-base sm:text-lg'
              }`}
            >
              {title}
            </h4>
            <p
              className={`mt-1 text-[#EAE2D6] truncate ${
                compact ? 'text-[11px]' : 'text-xs'
              }`}
            >
              {authorName}
            </p>
          </div>
        </>
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${theme.bg} p-4 sm:p-5`}
          style={{ color: theme.text }}
        >
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: `${theme.accent}44` }}
          >
            <span
              className="text-[10px] tracking-[0.18em] uppercase truncate"
              style={{ color: theme.accent }}
            >
              {genre || 'InkRoute Edition'}
            </span>
            <BookOpen className="h-3.5 w-3.5 shrink-0 opacity-75" style={{ color: theme.accent }} />
          </div>

          <div className="my-auto py-3 text-center">
            <h4
              className={`font-display leading-[1.18] text-balance ${
                compact ? 'text-sm' : 'text-lg sm:text-xl'
              }`}
            >
              {title}
            </h4>
            <div
              className="mx-auto my-3 h-px w-8"
              style={{ backgroundColor: `${theme.accent}88` }}
            />
            <p className={`tracking-wide opacity-90 truncate ${compact ? 'text-[11px]' : 'text-xs'}`}>
              {authorName}
            </p>
          </div>

          <div
            className="border-t pt-2 text-center text-[9px] tracking-[0.22em] uppercase opacity-75"
            style={{ borderColor: `${theme.accent}44`, color: theme.accent }}
          >
            InkRoute Africa
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-[6px] bg-gradient-to-r from-black/28 to-transparent" />
    </div>
  );
}
