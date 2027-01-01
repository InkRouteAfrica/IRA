import { useState, useRef, useEffect } from 'react';
import {
  Bell,
  ChevronDown,
  Feather,
  Gavel,
  LogOut,
  Menu,
  Moon,
  Shield,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AppView, UserProfile } from '../types.ts';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: UserProfile | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
}

const NAV_ITEMS: { view: AppView; label: string }[] = [
  { view: 'discover', label: 'Discover' },
  { view: 'library', label: 'Library' },
  { view: 'community', label: 'Community' },
  { view: 'competitions', label: 'Competitions' },
  { view: 'authors', label: 'Authors' },
];

export function Navbar({
  currentView,
  onNavigate,
  user,
  darkMode,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onOpenNotifications,
  onOpenProfile,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const unread = user?.unreadNotifications ?? 0;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5DDD0] dark:border-[#332B25] bg-[#FAF7F2]/95 dark:bg-[#14110F]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => {
            onNavigate('home');
            setMobileOpen(false);
          }}
          className="font-display text-xl font-semibold tracking-tight text-[#1F1A17] dark:text-[#F2ECE3] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#6B4423]"
        >
          InkRoute Africa
        </button>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5C5248] dark:text-[#C6BAB0]">
          {NAV_ITEMS.map((item) => {
            const active =
              currentView === item.view ||
              (item.view === 'authors' && currentView === 'author') ||
              (item.view === 'discover' && currentView === 'book');
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => onNavigate(item.view)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#1F1A17] dark:text-[#F2ECE3]'
                    : 'hover:text-[#1F1A17] dark:hover:text-[#F2ECE3]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#6B4423] dark:bg-[#C89F5C]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-2 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#231D19] px-3.5 py-2 text-xs font-medium text-[#1F1A17] dark:text-[#F2ECE3] hover:border-[#C8B9A6] dark:hover:border-[#4D4138] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[120px] truncate">{user.displayName}</span>
                {unread > 0 && (
                  <span className="text-[11px] font-semibold text-[#6B4423] dark:text-[#D4AE6A] tabular-nums">
                    ({unread})
                  </span>
                )}
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-lg border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] shadow-lg py-1.5 z-50">
                  <div className="px-4 py-2.5 border-b border-[#EFE8DC] dark:border-[#2E2621]">
                    <p className="text-sm font-medium text-[#1F1A17] dark:text-[#F2ECE3] truncate">
                      {user.displayName}
                    </p>
                    <p className="text-xs text-[#7C7064] dark:text-[#988B7F] capitalize">
                      {user.role} account
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('library');
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                  >
                    <UserIcon className="h-4 w-4 text-[#7C7064]" />
                    <span>Personal Library</span>
                  </button>

                  {(user.role === 'writer' || user.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('writer');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                    >
                      <Feather className="h-4 w-4 text-[#6B4423] dark:text-[#C89F5C]" />
                      <span>Writer Workspace</span>
                    </button>
                  )}

                  {(user.role === 'judge' || user.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('judge');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                    >
                      <Gavel className="h-4 w-4 text-[#6B4423] dark:text-[#C89F5C]" />
                      <span>Judge Dashboard</span>
                    </button>
                  )}

                  {user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('admin');
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                    >
                      <Shield className="h-4 w-4 text-[#6B4423] dark:text-[#C89F5C]" />
                      <span>Admin Control Centre</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[#EFE8DC] dark:border-[#2E2621]" />

                  <button
                    type="button"
                    onClick={() => {
                      onOpenNotifications();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 text-[#7C7064]" />
                      <span>Notifications</span>
                    </span>
                    {unread > 0 && (
                      <span className="text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] tabular-nums">
                        {unread}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onOpenProfile();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                  >
                    <UserIcon className="h-4 w-4 text-[#7C7064]" />
                    <span>Account & Profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                  >
                    {darkMode ? (
                      <Sun className="h-4 w-4 text-[#C89F5C]" />
                    ) : (
                      <Moon className="h-4 w-4 text-[#7C7064]" />
                    )}
                    <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
                  </button>

                  <div className="my-1 border-t border-[#EFE8DC] dark:border-[#2E2621]" />

                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-[#7A3528] dark:text-[#E09B8C] hover:bg-[#FAF7F2] dark:hover:bg-[#29221D] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((o) => !o)}
            className="md:hidden p-2 rounded-md text-[#1F1A17] dark:text-[#F2ECE3] hover:bg-[#EFE8DC] dark:hover:bg-[#231D19]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E5DDD0] dark:border-[#332B25] bg-[#FAF7F2] dark:bg-[#14110F] px-4 py-3 space-y-1">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.view}
              type="button"
              onClick={() => {
                onNavigate(item.view);
                setMobileOpen(false);
              }}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#1F1A17] dark:text-[#F2ECE3] border-b border-[#EFE8DC] dark:border-[#241E1A] last:border-b-0"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center gap-2 pt-2.5 text-sm text-[#5C5248] dark:text-[#C6BAB0]"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}</span>
          </button>
        </div>
      )}
    </header>
  );
}
