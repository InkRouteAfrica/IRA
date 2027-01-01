import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Highlighter,
  List,
  Maximize2,
  Minimize2,
  Moon,
  Plus,
  Sun,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { authFetch, optionalAuthFetch } from '../lib/firebase.ts';
import type { BookmarkItem, ChapterData, HighlightItem, UserProfile } from '../types.ts';

interface ReadingRoomProps {
  bookId: number;
  initialChapterNumber?: number;
  user: UserProfile | null;
  onExit: () => void;
  onRequireAuth: () => void;
}

type ReadingTone = 'paper' | 'sepia' | 'night';

const TONE_CLASSES: Record<ReadingTone, { page: string; bar: string; panel: string; muted: string; border: string; highlight: string }> = {
  paper: {
    page: 'bg-[#FAF7F2] text-[#1F1A17]',
    bar: 'bg-[#FAF7F2]/95 text-[#1F1A17]',
    panel: 'bg-[#F4EFE6] text-[#1F1A17]',
    muted: 'text-[#6E6257]',
    border: 'border-[#E2D9C9]',
    highlight: 'bg-[#F6E4B5] text-[#1F1A17]',
  },
  sepia: {
    page: 'bg-[#F1E6D2] text-[#2C2118]',
    bar: 'bg-[#F1E6D2]/95 text-[#2C2118]',
    panel: 'bg-[#E7DAC1] text-[#2C2118]',
    muted: 'text-[#6B5744]',
    border: 'border-[#D5C4A6]',
    highlight: 'bg-[#E6CC90] text-[#2C2118]',
  },
  night: {
    page: 'bg-[#14110F] text-[#EAE2D6]',
    bar: 'bg-[#14110F]/95 text-[#EAE2D6]',
    panel: 'bg-[#1D1815] text-[#EAE2D6]',
    muted: 'text-[#9F9184]',
    border: 'border-[#2E2621]',
    highlight: 'bg-[#4E3C22] text-[#F7E8CC]',
  },
};

export function ReadingRoom({
  bookId,
  initialChapterNumber,
  user,
  onExit,
  onRequireAuth,
}: ReadingRoomProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bookMeta, setBookMeta] = useState<{ id: number; title: string; subtitle: string; genre: string } | null>(null);
  const [chapters, setChapters] = useState<ChapterData[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [activeChapterNum, setActiveChapterNum] = useState(initialChapterNumber ?? 1);

  const [tone, setTone] = useState<ReadingTone>('paper');
  const [fontSize, setFontSize] = useState(19);
  const [lineHeight, setLineHeight] = useState(1.85);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chapters' | 'bookmarks' | 'notes'>('chapters');
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [scrollPct, setScrollPct] = useState(0);
  const [saveStatus, setSaveStatus] = useState('');
  const [selectedPassage, setSelectedPassage] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [bookmarkLabel, setBookmarkLabel] = useState('');

  const scrollRef = useRef<HTMLDivElement>(null);
  const saveTimerRef = useRef<number | null>(null);

  const loadReadingRoom = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await optionalAuthFetch(`/api/books/${bookId}/chapters`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to open reading room.');
      setBookMeta(data.book);
      setChapters(data.chapters || []);
      setBookmarks(data.bookmarks || []);
      setHighlights(data.highlights || []);
      const startChapter =
        initialChapterNumber ??
        data.progress?.currentChapterNumber ??
        (data.chapters?.[0]?.chapterNumber ?? 1);
      setActiveChapterNum(startChapter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load book.');
    } finally {
      setLoading(false);
    }
  }, [bookId, initialChapterNumber]);

  useEffect(() => {
    loadReadingRoom();
  }, [loadReadingRoom]);

  const activeIndex = Math.max(
    0,
    chapters.findIndex((c) => c.chapterNumber === activeChapterNum),
  );
  const activeChapter = chapters[activeIndex] ?? chapters[0];

  const totalProgressPct =
    chapters.length > 0
      ? Math.min(
          100,
          Math.round(((activeIndex + scrollPct / 100) / chapters.length) * 100),
        )
      : 0;

  const persistProgress = useCallback(
    (chapNum: number, sPct: number, overallPct: number) => {
      if (!user) return;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(async () => {
        try {
          await authFetch('/api/reading-list', {
            method: 'PUT',
            body: JSON.stringify({
              bookId,
              shelf: overallPct >= 98 ? 'completed' : 'reading',
              currentChapterNumber: chapNum,
              scrollPercent: sPct,
              progressPercent: overallPct,
            }),
          });
          setSaveStatus('Position saved');
          window.setTimeout(() => setSaveStatus(''), 1800);
        } catch {
          // Silent background save failure
        }
      }, 650);
    },
    [user, bookId],
  );

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    const pct = max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 100;
    setScrollPct(pct);
    const overall =
      chapters.length > 0
        ? Math.min(100, Math.round(((activeIndex + pct / 100) / chapters.length) * 100))
        : pct;
    persistProgress(activeChapterNum, pct, overall);
  };

  const goToChapter = (chapterNum: number) => {
    setActiveChapterNum(chapterNum);
    setScrollPct(0);
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    const nextIdx = chapters.findIndex((c) => c.chapterNumber === chapterNum);
    const overall = chapters.length > 0 ? Math.round((nextIdx / chapters.length) * 100) : 0;
    persistProgress(chapterNum, 0, overall);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Browser may restrict fullscreen in sandboxed iframe
      setIsFullscreen((v) => !v);
    }
  };

  const handleAddBookmark = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!activeChapter) return;
    try {
      const res = await authFetch('/api/bookmarks', {
        method: 'POST',
        body: JSON.stringify({
          bookId,
          chapterNumber: activeChapter.chapterNumber,
          chapterTitle: activeChapter.title,
          label: bookmarkLabel.trim() || `Saved at ${scrollPct}%`,
          positionPercent: scrollPct,
        }),
      });
      const data = await res.json();
      if (res.ok && data.bookmark) {
        setBookmarks((prev) => [data.bookmark, ...prev]);
        setBookmarkLabel('');
        setSaveStatus('Bookmarked');
        window.setTimeout(() => setSaveStatus(''), 1800);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteBookmark = async (id: number) => {
    const res = await authFetch(`/api/bookmarks/${id}`, { method: 'DELETE' });
    if (res.ok) setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleCaptureSelection = () => {
    const sel = window.getSelection()?.toString().trim() ?? '';
    if (sel.length > 2) {
      setSelectedPassage(sel.slice(0, 800));
      setNoteModalOpen(true);
    }
  };

  const handleSaveHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!activeChapter || !selectedPassage.trim()) return;
    const res = await authFetch('/api/highlights', {
      method: 'POST',
      body: JSON.stringify({
        bookId,
        chapterNumber: activeChapter.chapterNumber,
        selectedText: selectedPassage.trim(),
        note: noteInput.trim(),
        color: 'gold',
      }),
    });
    const data = await res.json();
    if (res.ok && data.highlight) {
      setHighlights((prev) => [data.highlight, ...prev]);
      setSelectedPassage('');
      setNoteInput('');
      setNoteModalOpen(false);
      setDrawerOpen(true);
      setDrawerTab('notes');
    }
  };

  const handleDeleteHighlight = async (id: number) => {
    const res = await authFetch(`/api/highlights/${id}`, { method: 'DELETE' });
    if (res.ok) setHighlights((prev) => prev.filter((h) => h.id !== id));
  };

  const c = TONE_CLASSES[tone];

  if (loading) {
    return (
      <div className={`fixed inset-0 z-50 flex items-center justify-center ${c.page}`}>
        <p className="font-reading text-base italic">Preparing the Reading Room...</p>
      </div>
    );
  }

  if (error || !bookMeta || !activeChapter) {
    return (
      <div className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 px-6 text-center ${c.page}`}>
        <p className="font-display text-2xl">{error || 'This manuscript has no readable chapters yet.'}</p>
        <button
          type="button"
          onClick={onExit}
          className="rounded-md bg-[#6B4423] px-5 py-2.5 text-sm font-medium text-white cursor-pointer"
        >
          Return to Library
        </button>
      </div>
    );
  }

  const paragraphs = activeChapter.content.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chapterHighlights = highlights.filter((h) => h.chapterNumber === activeChapter.chapterNumber);

  const renderParagraph = (para: string, idx: number) => {
    const match = chapterHighlights.find((h) => h.selectedText && para.includes(h.selectedText));
    if (!match) {
      return (
        <p
          key={idx}
          className={`font-reading mb-6 ${idx === 0 ? 'drop-cap' : ''}`}
          style={{ fontSize: `${fontSize}px`, lineHeight }}
        >
          {para}
        </p>
      );
    }
    const splitIdx = para.indexOf(match.selectedText);
    const before = para.slice(0, splitIdx);
    const marked = para.slice(splitIdx, splitIdx + match.selectedText.length);
    const after = para.slice(splitIdx + match.selectedText.length);
    return (
      <p
        key={idx}
        className={`font-reading mb-6 ${idx === 0 ? 'drop-cap' : ''}`}
        style={{ fontSize: `${fontSize}px`, lineHeight }}
      >
        {before}
        <mark className={`rounded px-0.5 ${c.highlight}`} title={match.note || 'Saved highlight'}>
          {marked}
        </mark>
        {after}
      </p>
    );
  };

  return (
    <div className={`fixed inset-0 z-50 flex flex-col ${c.page} transition-colors duration-200`}>
      {/* Thin Top Reading Progress Hairline */}
      <div className="h-[2px] w-full bg-black/10 dark:bg-white/10">
        <div
          className="h-full bg-[#A67C37] transition-[width] duration-150"
          style={{ width: `${totalProgressPct}%` }}
        />
      </div>

      {/* Calm Reading Room Top Bar */}
      <header className={`flex h-14 items-center justify-between border-b px-4 sm:px-6 ${c.bar} ${c.border} backdrop-blur-sm shrink-0`}>
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Reading Room"
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${c.muted} hover:opacity-100 opacity-90 cursor-pointer shrink-0`}
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Exit</span>
          </button>
          <span className={`h-4 w-px ${c.border} border-r hidden sm:inline`} />
          <div className="min-w-0">
            <p className="font-display text-sm font-medium truncate">{bookMeta.title}</p>
            <p className={`text-[11px] truncate ${c.muted}`}>
              Ch. {activeChapter.chapterNumber} · {activeChapter.title}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {saveStatus && (
            <span className={`hidden md:inline text-[11px] mr-2 ${c.muted}`}>{saveStatus}</span>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedPassage('');
              setNoteModalOpen(true);
            }}
            aria-label="Add highlight or private note"
            title="Highlight & Note"
            className={`p-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer`}
          >
            <Highlighter className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleAddBookmark}
            aria-label="Bookmark current chapter"
            title="Bookmark chapter"
            className={`p-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer`}
          >
            <Bookmark className="h-4 w-4" />
          </button>

          {/* Typography Controls */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setTypeMenuOpen((o) => !o)}
              aria-label="Reading appearance settings"
              className="p-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <Type className="h-4 w-4" />
            </button>
            {typeMenuOpen && (
              <div className={`absolute right-0 mt-2 w-64 rounded-lg border p-4 shadow-xl z-50 space-y-4 ${c.panel} ${c.border}`}>
                <div>
                  <p className={`text-[11px] uppercase tracking-wider mb-2 ${c.muted}`}>Reading Paper</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      { id: 'paper', label: 'Paper', icon: Sun },
                      { id: 'sepia', label: 'Sepia', icon: Sun },
                      { id: 'night', label: 'Night', icon: Moon },
                    ] as const).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTone(t.id)}
                        className={`rounded border py-1.5 text-xs font-medium cursor-pointer ${
                          tone === t.id
                            ? 'border-[#6B4423] bg-[#6B4423] text-white'
                            : `${c.border} hover:opacity-80`
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className={c.muted}>Text Size</span>
                    <span className="tabular-nums">{fontSize}px</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.max(15, s - 1))}
                      className={`flex-1 rounded border py-1.5 text-xs cursor-pointer ${c.border}`}
                    >
                      A−
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontSize((s) => Math.min(25, s + 1))}
                      className={`flex-1 rounded border py-1.5 text-xs font-semibold cursor-pointer ${c.border}`}
                    >
                      A+
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className={c.muted}>Line Spacing</span>
                    <span className="tabular-nums">{lineHeight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="1.5"
                    max="2.2"
                    step="0.05"
                    value={lineHeight}
                    onChange={(e) => setLineHeight(Number(e.target.value))}
                    className="w-full accent-[#6B4423]"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-label="Open chapters and notes"
            className="p-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <List className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Toggle fullscreen"
            className="hidden sm:inline-flex p-2 rounded-md hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Reading Scroll Container */}
      <div className="relative flex-1 flex overflow-hidden">
        <main
          ref={scrollRef}
          onScroll={handleScroll}
          onMouseUp={handleCaptureSelection}
          className="flex-1 overflow-y-auto px-5 sm:px-8 py-12 sm:py-16"
        >
          <article className="mx-auto max-w-[68ch]">
            <header className={`mb-10 pb-8 border-b text-center ${c.border}`}>
              <p className={`text-xs tracking-[0.2em] uppercase ${c.muted}`}>
                Chapter {activeChapter.chapterNumber} of {chapters.length}
              </p>
              <h1 className="mt-3 font-display text-3xl sm:text-4xl font-medium text-balance leading-tight">
                {activeChapter.title}
              </h1>
              <p className={`mt-3 text-xs tabular-nums ${c.muted}`}>
                {activeChapter.wordCount.toLocaleString()} words · Approx. {Math.max(1, Math.round(activeChapter.wordCount / 220))} min read
              </p>
            </header>

            <div>
              {paragraphs.map((p, idx) => renderParagraph(p, idx))}
            </div>

            {/* Chapter Footer Navigation */}
            <nav className={`mt-16 pt-8 border-t flex items-center justify-between gap-4 ${c.border}`}>
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => goToChapter(chapters[activeIndex - 1].chapterNumber)}
                className={`inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${c.border}`}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Previous</span>
              </button>

              <span className={`text-xs tabular-nums ${c.muted}`}>
                {totalProgressPct}% complete
              </span>

              <button
                type="button"
                disabled={activeIndex >= chapters.length - 1}
                onClick={() => goToChapter(chapters[activeIndex + 1].chapterNumber)}
                className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] px-5 py-2.5 text-sm font-medium text-[#FAF7F2] hover:bg-[#533319] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <span>Next Chapter</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </nav>

            <p className={`mt-6 text-center text-xs ${c.muted}`}>
              Select any passage to highlight it or attach a private reading note.
            </p>
          </article>
        </main>

        {/* Slide-Out Library Drawer (Chapters, Bookmarks, Notes) */}
        {drawerOpen && (
          <aside className={`w-80 sm:w-96 border-l flex flex-col shrink-0 ${c.panel} ${c.border} shadow-2xl absolute right-0 inset-y-0 lg:static z-30`}>
            <div className={`flex items-center justify-between px-4 py-3 border-b ${c.border}`}>
              <div className="flex gap-3 text-xs font-semibold">
                {(['chapters', 'bookmarks', 'notes'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDrawerTab(t)}
                    className={`capitalize pb-1 cursor-pointer border-b-2 ${
                      drawerTab === t ? 'border-[#6B4423] opacity-100' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 cursor-pointer opacity-75 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {drawerTab === 'chapters' && (
                <>
                  {chapters.map((ch) => (
                    <button
                      key={ch.chapterNumber}
                      type="button"
                      onClick={() => {
                        goToChapter(ch.chapterNumber);
                        setDrawerOpen(false);
                      }}
                      className={`w-full text-left rounded-md px-3 py-2.5 text-sm cursor-pointer transition-colors ${
                        ch.chapterNumber === activeChapterNum
                          ? 'bg-[#6B4423] text-[#FAF7F2]'
                          : 'hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="tabular-nums text-xs opacity-70 mr-2">
                        {String(ch.chapterNumber).padStart(2, '0')}
                      </span>
                      <span className="font-reading">{ch.title}</span>
                    </button>
                  ))}
                </>
              )}

              {drawerTab === 'bookmarks' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={bookmarkLabel}
                      onChange={(e) => setBookmarkLabel(e.target.value)}
                      placeholder="Optional bookmark label..."
                      className={`flex-1 rounded border bg-transparent px-2.5 py-1.5 text-xs focus:outline-none ${c.border}`}
                    />
                    <button
                      type="button"
                      onClick={handleAddBookmark}
                      className="rounded bg-[#6B4423] px-2.5 py-1.5 text-white cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {bookmarks.length === 0 ? (
                    <p className={`text-xs pt-4 ${c.muted}`}>No bookmarks saved yet for this book.</p>
                  ) : (
                    bookmarks.map((b) => (
                      <div key={b.id} className={`flex items-start justify-between gap-2 border-b pb-2.5 ${c.border}`}>
                        <button
                          type="button"
                          onClick={() => goToChapter(b.chapterNumber)}
                          className="text-left cursor-pointer"
                        >
                          <p className="text-xs font-medium">Ch. {b.chapterNumber}: {b.chapterTitle}</p>
                          <p className={`text-[11px] ${c.muted}`}>{b.label}</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBookmark(b.id)}
                          className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {drawerTab === 'notes' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setNoteModalOpen(true)}
                    className="w-full rounded-md bg-[#6B4423] py-2 text-xs font-medium text-white cursor-pointer"
                  >
                    New Highlight or Private Note
                  </button>
                  {highlights.length === 0 ? (
                    <p className={`text-xs pt-3 ${c.muted}`}>
                      Select text inside the chapter to save highlights and personal annotations.
                    </p>
                  ) : (
                    highlights.map((h) => (
                      <div key={h.id} className={`border rounded-md p-3 space-y-1.5 ${c.border}`}>
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] uppercase tracking-wider ${c.muted}`}>
                            Ch. {h.chapterNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteHighlight(h.id)}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                        <blockquote className="font-reading italic text-xs leading-relaxed">
                          “{h.selectedText}”
                        </blockquote>
                        {h.note && (
                          <p className={`text-xs pt-1 ${c.muted}`}>{h.note}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Highlight / Private Note Dialog */}
      {noteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveHighlight}
            className={`w-full max-w-md rounded-lg border p-6 space-y-4 shadow-2xl ${c.panel} ${c.border}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-medium">Save Highlight & Note</h3>
              <button type="button" onClick={() => setNoteModalOpen(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className={`block text-xs mb-1 ${c.muted}`}>Selected passage</label>
              <textarea
                rows={3}
                required
                value={selectedPassage}
                onChange={(e) => setSelectedPassage(e.target.value)}
                placeholder="Paste or enter the passage to highlight..."
                className={`w-full rounded border bg-transparent px-3 py-2 font-reading text-sm focus:outline-none ${c.border}`}
              />
            </div>
            <div>
              <label className={`block text-xs mb-1 ${c.muted}`}>Private note (visible only to you)</label>
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Write a personal reflection..."
                className={`w-full rounded border bg-transparent px-3 py-2 text-sm focus:outline-none ${c.border}`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-4 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#6B4423] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save to Notebook
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
