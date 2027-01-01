import { useEffect, useState } from 'react';
import { BookOpen, Feather, X } from 'lucide-react';

interface AuthRoleModalProps {
  open: boolean;
  mode: 'signin' | 'onboarding';
  initialRole?: 'reader' | 'writer';
  busy?: boolean;
  error?: string;
  onClose?: () => void;
  onSelect: (role: 'reader' | 'writer') => void;
  onDirectSignIn?: () => void;
}

export function AuthRoleModal({
  open,
  mode,
  initialRole = 'reader',
  busy = false,
  error = '',
  onClose,
  onSelect,
  onDirectSignIn,
}: AuthRoleModalProps) {
  const [selected, setSelected] = useState<'reader' | 'writer'>(initialRole);

  useEffect(() => {
    if (open) {
      setSelected(initialRole);
    }
  }, [open, initialRole]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-xl rounded-lg border border-[#E5DDD0] dark:border-[#332B25] bg-[#FAF7F2] dark:bg-[#1A1613] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
              InkRoute Africa
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-medium text-[#1F1A17] dark:text-[#F2ECE3] text-balance">
              {mode === 'signin'
                ? 'Choose your account type'
                : 'Select how you will use InkRoute Africa'}
            </h2>
            <p className="mt-1.5 font-reading text-sm text-[#5C5248] dark:text-[#C6BAB0]">
              {mode === 'signin'
                ? 'Pick Reader or Writer below, then continue with your Google account.'
                : 'You can always switch between Reader and Writer later from your profile.'}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 text-[#7C7064] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setSelected('reader')}
            className={`text-left rounded-md border p-5 transition-colors cursor-pointer ${
              selected === 'reader'
                ? 'border-[#6B4423] dark:border-[#C89F5C] bg-[#FFFFFF] dark:bg-[#231D19]'
                : 'border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF]/60 dark:bg-[#1E1916]/60 hover:border-[#B8A893]'
            }`}
          >
            <BookOpen
              className={`h-5 w-5 ${
                selected === 'reader'
                  ? 'text-[#6B4423] dark:text-[#D4AE6A]'
                  : 'text-[#7C7064] dark:text-[#988B7F]'
              }`}
            />
            <h3 className="mt-3 font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
              Reader Account
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5C5248] dark:text-[#C6BAB0]">
              Discover books, build a personal library, highlight passages, keep private reading notes, and join discussions.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelected('writer')}
            className={`text-left rounded-md border p-5 transition-colors cursor-pointer ${
              selected === 'writer'
                ? 'border-[#6B4423] dark:border-[#C89F5C] bg-[#FFFFFF] dark:bg-[#231D19]'
                : 'border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF]/60 dark:bg-[#1E1916]/60 hover:border-[#B8A893]'
            }`}
          >
            <Feather
              className={`h-5 w-5 ${
                selected === 'writer'
                  ? 'text-[#6B4423] dark:text-[#D4AE6A]'
                  : 'text-[#7C7064] dark:text-[#988B7F]'
              }`}
            />
            <h3 className="mt-3 font-display text-lg font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
              Writer Account
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5C5248] dark:text-[#C6BAB0]">
              Upload PDF manuscripts, format chapters for the reading room, submit works for review, and enter competitions.
            </p>
          </button>
        </div>

        {error && (
          <p className="rounded-md border border-[#7A3528]/35 bg-[#F9EFEC] dark:bg-[#2B1B18] px-3.5 py-2 text-xs text-[#7A3528] dark:text-[#E7A396]">
            {error}
          </p>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSelect(selected)}
            className="w-full rounded-md bg-[#6B4423] dark:bg-[#C89F5C] py-3 text-sm font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] transition-colors cursor-pointer disabled:opacity-60"
          >
            {busy
              ? 'Signing in...'
              : mode === 'signin'
                ? `Continue with Google as ${selected === 'writer' ? 'Writer' : 'Reader'}`
                : `Open ${selected === 'writer' ? 'Writer Workspace' : 'Reader Library'}`}
          </button>
          {mode === 'signin' && onDirectSignIn && (
            <button
              type="button"
              disabled={busy}
              onClick={onDirectSignIn}
              className="w-full text-center text-xs font-medium text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer disabled:opacity-60"
            >
              Already have an account? Sign in directly with Google
            </button>
          )}
          <p className="text-center text-xs text-[#7C7064] dark:text-[#988B7F]">
            Invited judges and authorized accounts are taken straight to their assigned dashboard after signing in.
          </p>
        </div>
      </div>
    </div>
  );
}
