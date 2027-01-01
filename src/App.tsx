import { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { AppView, AuthorProfile, BookSummary, CompetitionItem, NotificationItem, UserProfile } from './types.ts';
import { Navbar } from './components/Navbar.tsx';
import { HomeView } from './components/HomeView.tsx';
import { DiscoverView } from './components/DiscoverView.tsx';
import { BookDetailView } from './components/BookDetailView.tsx';
import { ReadingRoom } from './components/ReadingRoom.tsx';
import { LibraryView } from './components/LibraryView.tsx';
import { WriterDashboard } from './components/WriterDashboard.tsx';
import { JudgeDashboard } from './components/JudgeDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { CommunityView } from './components/CommunityView.tsx';
import { CompetitionsView } from './components/CompetitionsView.tsx';
import { AuthorsView } from './components/AuthorsView.tsx';
import { NotificationsDrawer, ProfileSettingsModal } from './components/ProfileSettingsModal.tsx';
import { AuthRoleModal } from './components/AuthRoleModal.tsx';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [readingChapterNum, setReadingChapterNum] = useState<number | undefined>(undefined);
  const [selectedAuthorId, setSelectedAuthorId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState('All');

  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('inkroute-theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [authors, setAuthors] = useState<AuthorProfile[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'onboarding'>('signin');
  const [pendingRole, setPendingRole] = useState<'reader' | 'writer'>('reader');
  const [authBusy, setAuthBusy] = useState(false);
  const [judgeUpgradeBanner, setJudgeUpgradeBanner] = useState(false);
  const [deletionAlerts, setDeletionAlerts] = useState<NotificationItem[]>([]);
  const signingInRef = useRef(false);

  // Sync Tailwind v4 dark class
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('inkroute-theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const loadCatalog = useCallback(async () => {
    setCatalogError('');
    try {
      const [bRes, aRes, cRes] = await Promise.all([
        fetch('/api/books'),
        fetch('/api/authors'),
        fetch('/api/competitions'),
      ]);
      if (!bRes.ok) throw new Error('Unable to load catalog.');
      const [bData, aData, cData] = await Promise.all([bRes.json(), aRes.json(), cRes.json()]);
      setBooks(bData.books || []);
      setAuthors(aData.authors || []);
      setCompetitions(cData.competitions || []);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Could not load catalog.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadDeletionAlerts = useCallback(async () => {
    try {
      const res = await authFetch('/api/notifications');
      if (!res.ok) return;
      const data = await res.json();
      const items: NotificationItem[] = data.notifications || [];
      setDeletionAlerts(
        items.filter((n) => !n.isRead && n.title.startsWith('Manuscript Deleted')),
      );
    } catch {
      // ignore alert polling errors
    }
  }, []);

  const loadCurrentUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = await res.json();
        const nextUser: UserProfile = data.user;
        setUser((prev) => {
          if (prev && (prev.role === 'reader' || prev.role === 'writer') && nextUser.role === 'judge') {
            setJudgeUpgradeBanner(true);
          }
          return nextUser;
        });
        if ((nextUser.unreadNotifications ?? 0) > 0) {
          void loadDeletionAlerts();
        } else {
          setDeletionAlerts([]);
        }
        return nextUser;
      }
      return null;
    } catch {
      setUser(null);
      setDeletionAlerts([]);
      return null;
    }
  }, [loadDeletionAlerts]);

  useEffect(() => {
    loadCatalog();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        loadCurrentUser().then((synced) => {
          if (
            !signingInRef.current &&
            synced &&
            !synced.onboardingComplete &&
            (synced.role === 'reader' || synced.role === 'writer')
          ) {
            setPendingRole(synced.role === 'writer' ? 'writer' : 'reader');
            setAuthModalMode('onboarding');
            setAuthModalOpen(true);
          }
        });
      } else {
        setUser(null);
        setJudgeUpgradeBanner(false);
        setDeletionAlerts([]);
      }
    });
    return () => unsub();
  }, [loadCatalog, loadCurrentUser]);

  // Re-sync current user role and alerts on window focus and periodically
  useEffect(() => {
    const handleFocus = () => {
      if (auth.currentUser) {
        loadCurrentUser();
      }
    };
    window.addEventListener('focus', handleFocus);
    const interval = window.setInterval(() => {
      if (auth.currentUser) {
        loadCurrentUser();
      }
    }, 30_000);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(interval);
    };
  }, [loadCurrentUser]);

  const dismissDeletionAlert = async (alertId: number) => {
    setDeletionAlerts((prev) => prev.filter((a) => a.id !== alertId));
    setUser((prev) =>
      prev
        ? { ...prev, unreadNotifications: Math.max(0, (prev.unreadNotifications ?? 1) - 1) }
        : prev,
    );
    await authFetch(`/api/notifications/${alertId}/read`, { method: 'PATCH' }).catch(() => {});
  };

  const openSignIn = (preferredRole: 'reader' | 'writer' = 'reader') => {
    setAuthError('');
    setPendingRole(preferredRole);
    setAuthModalMode('signin');
    setAuthModalOpen(true);
  };

  const handleRoleConfirm = async (chosenRole: 'reader' | 'writer') => {
    setAuthError('');
    setAuthBusy(true);
    try {
      if (authModalMode === 'signin') {
        signingInRef.current = true;
        await signInWithGoogle();
        const synced = await loadCurrentUser();
        if (!synced) {
          throw new Error('Could not complete sign-in. Please try again.');
        }

        // Only update role if this account is a reader/writer (never override admin or invited judge)
        if (synced.role === 'reader' || synced.role === 'writer') {
          const patchRes = await authFetch('/api/me', {
            method: 'PATCH',
            body: JSON.stringify({ role: chosenRole, onboardingComplete: true }),
          });
          const patchData = await patchRes.json().catch(() => ({}));
          if (!patchRes.ok) {
            throw new Error(patchData.error || 'Could not save account selection.');
          }
          setUser({ ...synced, ...patchData.user });
          setAuthModalOpen(false);
          setView(chosenRole === 'writer' ? 'writer' : 'library');
          return;
        }

        if (synced.role === 'judge') {
          setJudgeUpgradeBanner(true);
          setAuthModalOpen(false);
          setView('judge');
          return;
        }

        if (synced.role === 'admin') {
          setAuthModalOpen(false);
          setView('admin');
          return;
        }

        setAuthModalOpen(false);
        return;
      }

      // Onboarding mode for an already signed-in reader/writer
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ role: chosenRole, onboardingComplete: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not save account selection.');
      }
      setUser((prev) => (prev ? { ...prev, ...data.user } : data.user));
      setAuthModalOpen(false);
      setView(chosenRole === 'writer' ? 'writer' : 'library');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    } finally {
      signingInRef.current = false;
      setAuthBusy(false);
    }
  };

  const handleDirectSignIn = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      signingInRef.current = true;
      await signInWithGoogle();
      const synced = await loadCurrentUser();
      if (!synced) {
        throw new Error('Could not complete sign-in. Please try again.');
      }

      if (synced.role === 'admin') {
        setAuthModalOpen(false);
        setView('admin');
        return;
      }

      if (synced.role === 'judge') {
        setJudgeUpgradeBanner(true);
        setAuthModalOpen(false);
        setView('judge');
        return;
      }

      if (!synced.onboardingComplete) {
        setPendingRole(synced.role === 'writer' ? 'writer' : 'reader');
        setAuthModalMode('onboarding');
        setAuthModalOpen(true);
        return;
      }

      setAuthModalOpen(false);
      setView(synced.role === 'writer' ? 'writer' : 'library');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    } finally {
      signingInRef.current = false;
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUser(null);
    setJudgeUpgradeBanner(false);
    setDeletionAlerts([]);
    setAuthModalOpen(false);
    setView('home');
  };

  const openBook = (bookId: number) => {
    setSelectedBookId(bookId);
    setView('book');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startReading = (bookId: number, chapterNumber?: number) => {
    setSelectedBookId(bookId);
    setReadingChapterNum(chapterNumber);
    setView('reader');
  };

  const openAuthor = (authorId: number | null) => {
    setSelectedAuthorId(authorId);
    setView(authorId ? 'author' : 'authors');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextView: AppView, id?: number) => {
    if (nextView === 'book' && id) {
      openBook(id);
      return;
    }
    if (nextView === 'author' && id) {
      openAuthor(id);
      return;
    }
    if (nextView !== 'author') setSelectedAuthorId(null);
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartPublishing = () => {
    if (!user) {
      openSignIn('writer');
      return;
    }
    if (user.role === 'writer' || user.role === 'admin') {
      setView('writer');
    } else {
      setProfileOpen(true);
    }
  };

  // Full-Viewport Distraction-Free Digital Reading Room
  if (view === 'reader' && selectedBookId) {
    return (
      <>
        <ReadingRoom
          bookId={selectedBookId}
          initialChapterNumber={readingChapterNum}
          user={user}
          onExit={() => setView(selectedBookId ? 'book' : 'home')}
          onRequireAuth={() => openSignIn('reader')}
        />
        <AuthRoleModal
          open={authModalOpen}
          mode={authModalMode}
          initialRole={pendingRole}
          busy={authBusy}
          error={authError}
          onClose={authModalMode === 'signin' ? () => setAuthModalOpen(false) : undefined}
          onSelect={handleRoleConfirm}
          onDirectSignIn={handleDirectSignIn}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1F1A17] dark:bg-[#14110F] dark:text-[#F2ECE3] transition-colors">
      <Navbar
        currentView={view}
        onNavigate={handleNavigate}
        user={user}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onSignIn={() => openSignIn('reader')}
        onSignOut={handleSignOut}
        onOpenNotifications={() => setNotifOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {judgeUpgradeBanner && user?.role === 'judge' && (
        <div className="border-b border-[#A67C37]/40 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs text-[#533319] dark:text-[#E5C687]">
            <span>
              Your account has been upgraded to Literary Judge. You now have access to the Judge Dashboard.
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setJudgeUpgradeBanner(false);
                  setView('judge');
                }}
                className="font-semibold underline cursor-pointer"
              >
                Open Judge Dashboard
              </button>
              <button
                type="button"
                onClick={() => setJudgeUpgradeBanner(false)}
                className="opacity-75 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {deletionAlerts.length > 0 && (
        <div className="border-b border-[#7A3528]/35 bg-[#F9EFEC] dark:bg-[#2B1B18] px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs text-[#7A3528] dark:text-[#E7A396]">
            <span>
              <strong className="font-semibold">{deletionAlerts[0].title}:</strong>{' '}
              {deletionAlerts[0].message}
              {deletionAlerts.length > 1 ? ` (+${deletionAlerts.length - 1} more alert${deletionAlerts.length > 2 ? 's' : ''})` : ''}
            </span>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="font-semibold underline cursor-pointer"
              >
                View Alerts
              </button>
              <button
                type="button"
                onClick={() => void dismissDeletionAlert(deletionAlerts[0].id)}
                className="opacity-80 hover:opacity-100 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {authError && !authModalOpen && (
        <div className="bg-[#F9EFEC] dark:bg-[#2B1B18] border-b border-[#7A3528]/30 px-4 py-2.5 text-center text-xs text-[#7A3528] dark:text-[#E7A396]">
          {authError}
        </div>
      )}

      {catalogError && (
        <div className="bg-[#F9EFEC] dark:bg-[#2B1B18] border-b border-[#7A3528]/30 px-4 py-2.5 text-center text-xs text-[#7A3528] dark:text-[#E7A396]">
          {catalogError}
        </div>
      )}

      <main className="flex-1">
        {catalogLoading && view === 'home' ? (
          <div className="py-32 text-center font-reading text-base italic text-[#7C7064]">
            Opening InkRoute Africa library...
          </div>
        ) : (
          <>
            {view === 'home' && (
              <HomeView
                books={books}
                authors={authors}
                competitions={competitions}
                onNavigate={handleNavigate}
                onSearch={(q) => {
                  setSearchQuery(q);
                  setGenreFilter('All');
                  setView('discover');
                }}
                onFilterGenre={(g) => {
                  setGenreFilter(g);
                  setSearchQuery('');
                  setView('discover');
                }}
                onOpenBook={openBook}
                onStartReading={startReading}
                onOpenAuthor={openAuthor}
                onStartPublishing={handleStartPublishing}
              />
            )}

            {view === 'discover' && (
              <DiscoverView
                books={books}
                initialQuery={searchQuery}
                initialGenre={genreFilter}
                onOpenBook={openBook}
                onStartReading={startReading}
              />
            )}

            {view === 'book' && selectedBookId && (
              <BookDetailView
                bookId={selectedBookId}
                user={user}
                onBack={() => setView('discover')}
                onStartReading={startReading}
                onOpenAuthor={openAuthor}
                onRequireAuth={() => openSignIn('reader')}
              />
            )}

            {view === 'library' && (
              <LibraryView
                user={user}
                onRequireAuth={() => openSignIn('reader')}
                onOpenBook={openBook}
                onStartReading={startReading}
                onOpenAuthor={openAuthor}
              />
            )}

            {view === 'writer' && user && (user.role === 'writer' || user.role === 'admin') && (
              <WriterDashboard
                user={user}
                onStartReading={startReading}
                onRefreshCatalog={loadCatalog}
              />
            )}

            {view === 'judge' && user && (user.role === 'judge' || user.role === 'admin') && (
              <JudgeDashboard onStartReading={startReading} />
            )}

            {view === 'admin' && user && user.role === 'admin' && (
              <AdminDashboard onStartReading={startReading} onRefreshCatalog={loadCatalog} />
            )}

            {view === 'community' && (
              <CommunityView
                user={user}
                books={books}
                onRequireAuth={() => openSignIn('reader')}
                onOpenBook={openBook}
              />
            )}

            {view === 'competitions' && (
              <CompetitionsView
                user={user}
                onNavigateWriter={handleStartPublishing}
                onStartReading={startReading}
                onRequireAuth={() => openSignIn('reader')}
              />
            )}

            {(view === 'authors' || view === 'author') && (
              <AuthorsView
                authors={authors}
                selectedAuthorId={selectedAuthorId}
                user={user}
                onSelectAuthor={openAuthor}
                onOpenBook={openBook}
                onRequireAuth={() => openSignIn('reader')}
                onRefreshAuthors={loadCatalog}
              />
            )}
          </>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-[#E5DDD0] dark:border-[#2C2520] bg-[#F4EFE6]/70 dark:bg-[#191512]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-[#E5DDD0] dark:border-[#2C2520]">
            <div className="md:col-span-5 space-y-3">
              <p className="font-display text-2xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                InkRoute Africa
              </p>
              <p className="font-reading text-sm leading-relaxed text-[#5C5248] dark:text-[#B5A99E] max-w-sm">
                An independent digital publishing ecosystem, reading room, and literary community dedicated to African storytelling.
              </p>
            </div>
            <div className="md:col-span-2 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#7C7064] mb-3">Library</p>
              <button type="button" onClick={() => handleNavigate('discover')} className="block hover:underline cursor-pointer">Discover Books</button>
              <button type="button" onClick={() => handleNavigate('authors')} className="block hover:underline cursor-pointer">Authors</button>
              <button type="button" onClick={() => handleNavigate('library')} className="block hover:underline cursor-pointer">Personal Library</button>
            </div>
            <div className="md:col-span-2 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#7C7064] mb-3">Community</p>
              <button type="button" onClick={() => handleNavigate('community')} className="block hover:underline cursor-pointer">Discussions</button>
              <button type="button" onClick={() => handleNavigate('competitions')} className="block hover:underline cursor-pointer">Competitions</button>
              <button type="button" onClick={handleStartPublishing} className="block hover:underline cursor-pointer">Publish With Us</button>
            </div>
            <div className="md:col-span-3 space-y-2 text-xs">
              <p className="font-semibold uppercase tracking-wider text-[#7C7064] mb-3">Appearance</p>
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="text-left hover:underline cursor-pointer"
              >
                {darkMode ? 'Switch to Light Paper Theme' : 'Switch to Dark Reading Theme'}
              </button>
            </div>
          </div>
          <p className="pt-6 text-xs text-[#7C7064] dark:text-[#988B7F]">
            © {new Date().getFullYear()} InkRoute Africa. All published rights remain with their respective authors.
          </p>
        </div>
      </footer>

      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onNavigate={handleNavigate}
        onMarkedRead={() => {
          setDeletionAlerts([]);
          setUser((prev) => (prev ? { ...prev, unreadNotifications: 0 } : prev));
        }}
        onItemRead={(id) => {
          setDeletionAlerts((prev) => prev.filter((a) => a.id !== id));
          setUser((prev) =>
            prev
              ? { ...prev, unreadNotifications: Math.max(0, (prev.unreadNotifications ?? 1) - 1) }
              : prev,
          );
        }}
      />

      {user && (
        <ProfileSettingsModal
          open={profileOpen}
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={(updated) => setUser(updated)}
        />
      )}

      <AuthRoleModal
        open={authModalOpen}
        mode={authModalMode}
        initialRole={pendingRole}
        busy={authBusy}
        error={authError}
        onClose={authModalMode === 'signin' ? () => setAuthModalOpen(false) : undefined}
        onSelect={handleRoleConfirm}
        onDirectSignIn={handleDirectSignIn}
      />
    </div>
  );
}
