import { useState, useEffect, useCallback } from 'react';
import { BookOpen, FileText, Image as ImageIcon, Link2, Plus, Trash2, Upload } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  COVER_THEMES,
  GENRES,
  type BookSummary,
  type ChapterData,
  type CompetitionItem,
  type UserProfile,
} from '../types.ts';
import { BookCover } from './BookCover.tsx';

interface WriterDashboardProps {
  user: UserProfile;
  onStartReading: (bookId: number) => void;
  onRefreshCatalog: () => void;
}

export function WriterDashboard({ user, onStartReading, onRefreshCatalog }: WriterDashboardProps) {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'catalog' | 'submit' | 'competitions'>('catalog');

  // Form state
  const [editingBookId, setEditingBookId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [genre, setGenre] = useState<string>(GENRES[0]);
  const [language, setLanguage] = useState('English');
  const [coverTheme, setCoverTheme] = useState('walnut');
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverMode, setCoverMode] = useState<'upload' | 'url'>('upload');
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [coverFileLabel, setCoverFileLabel] = useState<string | null>(null);
  const [coverError, setCoverError] = useState('');
  const [coverProcessing, setCoverProcessing] = useState(false);
  const [coverDragging, setCoverDragging] = useState(false);
  const [manuscriptFilename, setManuscriptFilename] = useState<string | null>(null);
  const [chapters, setChapters] = useState<ChapterData[]>([
    { chapterNumber: 1, title: 'Chapter One', content: '', wordCount: 0 },
  ]);
  const [extracting, setExtracting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Competition entry
  const [entryCompId, setEntryCompId] = useState<number | null>(null);
  const [entryBookId, setEntryBookId] = useState<number | null>(null);
  const [entryStatement, setEntryStatement] = useState('');

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [booksRes, compRes] = await Promise.all([
  authFetch('/api/books?mine=true'),
  authFetch('/api/competitions'),
]);
      const booksData = await booksRes.json();
      const compData = await compRes.json();
      setBooks(booksData.books || []);
      setCompetitions((compData.competitions || []).filter((c: CompetitionItem) => c.status === 'open'));
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingBookId(null);
    setTitle('');
    setSubtitle('');
    setDescription('');
    setGenre(GENRES[0]);
    setLanguage('English');
    setCoverTheme('walnut');
    setCoverUrl(null);
    setCoverMode('upload');
    setCoverUrlInput('');
    setCoverFileLabel(null);
    setCoverError('');
    setManuscriptFilename(null);
    setChapters([{ chapterNumber: 1, title: 'Chapter One', content: '', wordCount: 0 }]);
    setError('');
    setNotice('');
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    setError('');
    setNotice('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await authFetch('/api/manuscripts/extract', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

if (!res.ok) {
  throw new Error(data?.error || 'Could not process PDF.');
}

const extractedChapters = Array.isArray(data?.chapters)
  ? data.chapters
  : [];

if (extractedChapters.length === 0) {
  throw new Error(
    'No readable chapters were extracted. Please check that the PDF contains selectable text and clearly labelled chapters.'
  );
}

const totalWords = Number(data?.totalWords) || 0;
const pageCount = Number(data?.pageCount) || 0;

setManuscriptFilename(data.filename || file.name);
setChapters(extractedChapters);

if (!title.trim()) {
  setTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
}

setNotice(
  `Extracted ${extractedChapters.length} readable chapter(s) (${totalWords.toLocaleString()} words) from ${pageCount} PDF page(s). Please review the chapters before submitting.`
);

  const optimizeCoverImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string') {
          reject(new Error('Invalid image file.'));
          return;
        }
        // Keep compact PNG/JPEG/WebP files as-is to preserve crispness
        if (file.size <= 900_000) {
          resolve(result);
          return;
        }
        const img = new window.Image();
        img.onerror = () => reject(new Error('Could not decode image file.'));
        img.onload = () => {
          const maxW = 900;
          const maxH = 1200;
          const scale = Math.min(1, maxW / img.width, maxH / img.height);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', 0.86);
          if (compressed.length > 2_400_000) {
            reject(new Error('Compressed cover is still too large. Please choose a smaller image.'));
            return;
          }
          resolve(compressed);
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

  const processCoverFile = async (file: File) => {
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setCoverError('Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setCoverError('Cover image must be under 8 MB.');
      return;
    }
    setCoverProcessing(true);
    setCoverError('');
    try {
      const dataUrl = await optimizeCoverImage(file);
      setCoverUrl(dataUrl);
      setCoverUrlInput('');
      setCoverFileLabel(`${file.name} (${(file.size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Unable to load cover image.');
    } finally {
      setCoverProcessing(false);
    }
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processCoverFile(file);
    }
    e.target.value = '';
  };

  const handleApplyCoverUrl = (rawValue?: string) => {
    const trimmed = (rawValue ?? coverUrlInput).trim();
    if (!trimmed) {
      setCoverError('');
      setCoverUrl(null);
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setCoverError('Cover URL must start with https:// or http://');
        return;
      }
      setCoverError('');
      setCoverFileLabel(null);
      setCoverUrl(trimmed);
    } catch {
      setCoverError('Please enter a valid image URL starting with https:// or http://');
    }
  };

  const handleSubmitBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    let effectiveCoverUrl = coverUrl;
    if (coverMode === 'url' && coverUrlInput.trim()) {
      const trimmed = coverUrlInput.trim();
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setCoverError('Cover URL must start with https:// or http://');
          setError('Please enter a valid cover image URL or clear it to use a cloth-bound cover.');
          return;
        }
        effectiveCoverUrl = trimmed;
      } catch {
        setCoverError('Please enter a valid image URL starting with https:// or http://');
        setError('Please enter a valid cover image URL or clear it to use a cloth-bound cover.');
        return;
      }
    }
    const validChapters = chapters.filter((c) => c.title.trim() && c.content.trim());
    if (validChapters.length === 0) {
      setError('Please include at least one chapter with readable text.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        title,
        subtitle,
        description,
        genre,
        language,
        coverTheme,
        coverUrl: effectiveCoverUrl,
        manuscriptFilename,
        chapters: validChapters.map((c, idx) => ({
          chapterNumber: idx + 1,
          title: c.title,
          content: c.content,
        })),
        resubmit: Boolean(editingBookId),
      };

      const res = await authFetch(editingBookId ? `/api/books/${editingBookId}` : '/api/books', {
        method: editingBookId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed.');
      resetForm();
      setNotice(
        editingBookId
          ? 'Manuscript updated and resubmitted for editorial review.'
          : 'Manuscript submitted! It is now Pending administrator review.',
      );
      setTab('catalog');
      await loadData();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save manuscript.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditExisting = async (book: BookSummary) => {
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/books/${book.id}/chapters`);
      const data = await res.json();
      setEditingBookId(book.id);
      setTitle(book.title);
      setSubtitle(book.subtitle || '');
      setDescription(book.description);
      setGenre(book.genre);
      setLanguage(book.language);
      setCoverTheme(book.coverTheme);
      setCoverUrl(book.coverUrl);
      setCoverError('');
      setCoverFileLabel(null);
      if (book.coverUrl && (book.coverUrl.startsWith('http://') || book.coverUrl.startsWith('https://'))) {
        setCoverMode('url');
        setCoverUrlInput(book.coverUrl);
      } else {
        setCoverMode('upload');
        setCoverUrlInput('');
      }
      setChapters(data.chapters || [{ chapterNumber: 1, title: 'Chapter 1', content: '', wordCount: 0 }]);
      setTab('submit');
    } catch (err) {
      console.error(err);
    }
  };

  const handleWithdraw = async (bookId: number) => {
    const res = await authFetch(`/api/books/${bookId}/withdraw`, { method: 'POST' });
    if (res.ok) {
      await loadData();
      onRefreshCatalog();
    }
  };

  const handleDeleteBook = async (book: BookSummary) => {
    setError('');
    setNotice('');
    setDeletingId(book.id);
    try {
      const res = await authFetch(`/api/books/${book.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to delete manuscript.');
      }
      if (editingBookId === book.id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      setNotice(
        user.role === 'admin'
          ? `"${book.title}" has been permanently deleted.`
          : `"${book.title}" has been permanently deleted. The administrator has been notified.`,
      );
      await loadData();
      onRefreshCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete manuscript.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleEnterCompetition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryCompId || !entryBookId) return;
    setError('');
    setNotice('');
    const res = await authFetch(`/api/competitions/${entryCompId}/enter`, {
      method: 'POST',
      body: JSON.stringify({ bookId: entryBookId, statement: entryStatement }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not enter competition.');
      return;
    }
    setNotice('Your entry has been submitted to the competition.');
    setEntryCompId(null);
    setEntryStatement('');
  };

  const totalReads = books.reduce((sum, b) => sum + b.readCount, 0);
  const publishedCount = books.filter((b) => b.status === 'published').length;
  const pendingCount = books.filter((b) => b.status === 'pending').length;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
        <div>
          <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
            Publishing Workspace
          </p>
          <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
            Writer’s Studio
          </h1>
          <p className="mt-1 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
            Signed in as {user.displayName}. Upload PDF manuscripts to extract structured chapters for digital reading.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetForm();
            setTab('submit');
          }}
          className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2.5 text-sm font-medium text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] transition-colors cursor-pointer self-start"
        >
          <Plus className="h-4 w-4" />
          <span>New Manuscript</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-6 border-t border-b border-[#E5DDD0] dark:border-[#2C2520] py-6 mb-8">
        <div>
          <p className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">{publishedCount}</p>
          <p className="text-xs text-[#7C7064]">Published Works</p>
        </div>
        <div>
          <p className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">{pendingCount}</p>
          <p className="text-xs text-[#7C7064]">Pending Review</p>
        </div>
        <div>
          <p className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">{totalReads.toLocaleString()}</p>
          <p className="text-xs text-[#7C7064]">Total Reader Visits</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-8">
        {([
          { id: 'catalog', label: 'My Submissions' },
          { id: 'submit', label: editingBookId ? 'Edit Manuscript' : 'Upload & Format Manuscript' },
          { id: 'competitions', label: 'Enter Competitions' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-md text-xs font-semibold cursor-pointer ${
              tab === t.id
                ? 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
                : 'border border-[#E5DDD0] dark:border-[#332B25] text-[#5C5248] dark:text-[#C6BAB0]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-6 rounded-md border border-[#A67C37]/50 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-3 text-sm text-[#533319] dark:text-[#E5C687]">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-6 rounded-md border border-[#7A3528]/40 bg-[#F9EFEC] dark:bg-[#2B1B18] px-4 py-3 text-sm text-[#7A3528] dark:text-[#E7A396]">
          {error}
        </div>
      )}

      {/* TAB: My Submissions */}
      {tab === 'catalog' && (
        loading ? (
          <p className="text-sm text-[#7C7064]">Loading your manuscripts...</p>
        ) : books.length === 0 ? (
          <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-12 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#988B7F]" />
            <h3 className="mt-3 font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
              No manuscripts submitted yet
            </h3>
            <p className="mt-2 text-sm text-[#7C7064]">
              Upload a PDF manuscript to automatically extract structured chapters for editorial review.
            </p>
            <button
              type="button"
              onClick={() => setTab('submit')}
              className="mt-5 rounded-md bg-[#6B4423] px-5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Upload First Manuscript
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {books.map((book) => (
              <div
                key={book.id}
                className="flex flex-col sm:flex-row gap-5 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5"
              >
                <div className="w-20 shrink-0">
                  <BookCover
                    title={book.title}
                    authorName={user.displayName}
                    coverUrl={book.coverUrl}
                    coverTheme={book.coverTheme}
                    compact
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">{book.title}</h3>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#6B4423] dark:text-[#D4AE6A]">
                      {book.status === 'published' ? 'Approved / Published' : book.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#7C7064] tabular-nums">
                    {book.genre} · {book.chapterCount ?? 0} chapters · {book.wordCount.toLocaleString()} words · {book.readCount.toLocaleString()} reads
                  </p>
                  {book.status === 'rejected' && book.rejectionFeedback && (
                    <div className="rounded border border-[#7A3528]/30 bg-[#FAF1EE] dark:bg-[#2A1C19] px-3 py-2 text-xs text-[#7A3528] dark:text-[#E5A092]">
                      <strong>Editorial Feedback:</strong> {book.rejectionFeedback}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-4 pt-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onStartReading(book.id)}
                      className="inline-flex items-center gap-1 font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Preview in Reading Room</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditExisting(book)}
                      className="text-[#5C5248] dark:text-[#C6BAB0] hover:underline cursor-pointer"
                    >
                      Edit Details & Chapters
                    </button>
                    {book.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleWithdraw(book.id)}
                        className="text-[#7A3528] dark:text-[#E09B8C] hover:underline cursor-pointer"
                      >
                        Withdraw
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId((prev) => (prev === book.id ? null : book.id))
                      }
                      className="inline-flex items-center gap-1 text-[#7A3528] dark:text-[#E09B8C] hover:underline cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                  {confirmDeleteId === book.id && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#7A3528]/35 bg-[#F9EFEC] dark:bg-[#2B1B18] px-3.5 py-2.5 text-xs text-[#7A3528] dark:text-[#E7A396]">
                      <span>
                        Permanently delete &ldquo;{book.title}&rdquo;? This removes all chapters and cannot be undone.
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={deletingId === book.id}
                          className="rounded border border-[#7A3528]/30 px-2.5 py-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBook(book)}
                          disabled={deletingId === book.id}
                          className="rounded bg-[#7A3528] px-3 py-1 font-semibold text-white hover:bg-[#5E281E] cursor-pointer disabled:opacity-60"
                        >
                          {deletingId === book.id ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* TAB: Submit & Extract PDF */}
      {tab === 'submit' && (
        <form onSubmit={handleSubmitBook} className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-6">
            {/* Real PDF Extraction Dropzone */}
            <div className="rounded-md border border-dashed border-[#C7B7A2] dark:border-[#4A3D34] bg-[#F4EFE6]/70 dark:bg-[#1C1815] p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">
                    Upload Manuscript (PDF)
                  </h3>
                  <p className="mt-1 text-xs text-[#5C5248] dark:text-[#C6BAB0]">
                    Our manuscript processor extracts text and automatically structures readable chapters. You can review and edit every chapter below before submission.
                  </p>
                  {manuscriptFilename && (
                    <p className="mt-1 text-xs font-medium text-[#6B4423] dark:text-[#D4AE6A]">
                      Processed: {manuscriptFilename}
                    </p>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2.5 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer whitespace-nowrap shrink-0">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{extracting ? 'Processing PDF...' : 'Select PDF'}</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handlePdfUpload}
                    className="hidden"
                    disabled={extracting}
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-1">Book Title</label>
                <input
                  required
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-sm focus:border-[#6B4423] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-1">Subtitle (optional)</label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-sm focus:border-[#6B4423] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-1">Genre</label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-sm focus:outline-none"
                >
                  {GENRES.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-1">Language</label>
                <input
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-sm focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-1">Synopsis / Description</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write a compelling literary description for readers..."
                className="w-full rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-sm focus:border-[#6B4423] focus:outline-none"
              />
            </div>

            {/* Structured Chapter Editor */}
            <div className="space-y-4 pt-4 border-t border-[#E5DDD0] dark:border-[#2C2520]">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
                  Chapters ({chapters.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setChapters((prev) => [
                      ...prev,
                      {
                        chapterNumber: prev.length + 1,
                        title: `Chapter ${prev.length + 1}`,
                        content: '',
                        wordCount: 0,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Chapter</span>
                </button>
              </div>

              {chapters.map((ch, idx) => (
                <div
                  key={idx}
                  className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-4 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-[#7C7064] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <input
                      type="text"
                      required
                      value={ch.title}
                      onChange={(e) =>
                        setChapters((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)),
                        )
                      }
                      placeholder="Chapter Heading"
                      className="flex-1 rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-2.5 py-1.5 text-sm font-medium focus:outline-none"
                    />
                    {chapters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#7C7064] hover:text-[#7A3528] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <textarea
                    required
                    rows={7}
                    value={ch.content}
                    onChange={(e) =>
                      setChapters((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, content: e.target.value } : item)),
                      )
                    }
                    placeholder="Chapter prose. Separate paragraphs with a blank line."
                    className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 font-reading text-sm leading-relaxed focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-6 py-2.5 text-sm font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : editingBookId ? 'Save & Resubmit' : 'Submit for Editorial Review'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setTab('catalog');
                }}
                className="px-4 py-2 text-sm text-[#7C7064] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>

          {/* Right Cover Preview */}
          <div className="lg:col-span-4 space-y-5">
            <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">Edition Preview</h3>
            <div className="max-w-[230px]">
              <BookCover
                title={title || 'Untitled Edition'}
                authorName={user.displayName}
                coverUrl={coverUrl}
                coverTheme={coverTheme}
                genre={genre}
                onImageError={() =>
                  setCoverError('Could not load image preview. Check that the link points directly to an image file.')
                }
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0]">
                  Cover Artwork (optional)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#F4EFE6]/70 dark:bg-[#1C1815] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setCoverMode('upload');
                    setCoverError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    coverMode === 'upload'
                      ? 'bg-[#FFFFFF] dark:bg-[#2A231E] text-[#1F1A17] dark:text-[#F2ECE3] shadow-xs'
                      : 'text-[#7C7064] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3]'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Upload Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCoverMode('url');
                    setCoverError('');
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    coverMode === 'url'
                      ? 'bg-[#FFFFFF] dark:bg-[#2A231E] text-[#1F1A17] dark:text-[#F2ECE3] shadow-xs'
                      : 'text-[#7C7064] hover:text-[#1F1A17] dark:hover:text-[#F2ECE3]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Image URL</span>
                </button>
              </div>

              {coverMode === 'upload' ? (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setCoverDragging(true);
                  }}
                  onDragLeave={() => setCoverDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setCoverDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void processCoverFile(file);
                  }}
                  className={`flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
                    coverDragging
                      ? 'border-[#6B4423] bg-[#F4EFE6] dark:border-[#C89F5C] dark:bg-[#26201B]'
                      : 'border-[#C7B7A2] dark:border-[#4A3D34] bg-[#FFFFFF]/70 dark:bg-[#1E1916] hover:border-[#6B4423]'
                  }`}
                >
                  <Upload className="h-4 w-4 text-[#6B4423] dark:text-[#D4AE6A]" />
                  <span className="mt-2 text-xs font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
                    {coverProcessing ? 'Optimizing cover...' : 'Click to upload or drag & drop'}
                  </span>
                  <span className="mt-0.5 text-[11px] text-[#7C7064]">
                    PNG, JPEG, or WebP · max 8 MB
                  </span>
                  {coverFileLabel && (
                    <span className="mt-1.5 text-[11px] font-medium text-[#6B4423] dark:text-[#D4AE6A] truncate max-w-full">
                      {coverFileLabel}
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCoverUpload}
                    disabled={coverProcessing}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={coverUrlInput}
                      onChange={(e) => {
                        setCoverUrlInput(e.target.value);
                        if (coverError) setCoverError('');
                      }}
                      onBlur={() => {
                        if (coverUrlInput.trim()) handleApplyCoverUrl();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyCoverUrl();
                        }
                      }}
                      placeholder="https://example.com/cover.jpg"
                      className="flex-1 min-w-0 rounded-md border border-[#DCD2C4] dark:border-[#3A312A] bg-[#FFFFFF] dark:bg-[#1E1916] px-3 py-2 text-xs focus:border-[#6B4423] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyCoverUrl()}
                      className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-3 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] transition-colors cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                  <p className="text-[11px] text-[#7C7064]">
                    Paste a direct link to a PNG, JPEG, or WebP cover image.
                  </p>
                </div>
              )}

              {coverError && (
                <p className="text-xs text-[#7A3528] dark:text-[#E7A396]">
                  {coverError}
                </p>
              )}

              {coverUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCoverUrl(null);
                    setCoverUrlInput('');
                    setCoverFileLabel(null);
                    setCoverError('');
                  }}
                  className="block text-xs text-[#7A3528] dark:text-[#E09B8C] hover:underline cursor-pointer"
                >
                  Remove cover image & use cloth-bound cover
                </button>
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-[#5C5248] dark:text-[#C6BAB0] mb-2">
                Cloth-Bound Cover Palette
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.keys(COVER_THEMES).map((themeKey) => (
                  <button
                    key={themeKey}
                    type="button"
                    onClick={() => setCoverTheme(themeKey)}
                    className={`px-2.5 py-1 rounded text-xs capitalize border cursor-pointer ${
                      coverTheme === themeKey
                        ? 'border-[#6B4423] bg-[#6B4423] text-white'
                        : 'border-[#DCD2C4] dark:border-[#3A312A]'
                    }`}
                  >
                    {themeKey}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB: Enter Competitions */}
      {tab === 'competitions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {competitions.length === 0 ? (
            <p className="text-sm text-[#7C7064]">No competitions are currently open for entry.</p>
          ) : (
            competitions.map((comp) => (
              <div
                key={comp.id}
                className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 space-y-3"
              >
                <p className="text-xs text-[#7C7064]">
                  {comp.category} · Deadline {new Date(comp.deadline).toLocaleDateString()}
                </p>
                <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">{comp.title}</h3>
                <p className="font-reading text-sm text-[#5C5248] dark:text-[#C6BAB0]">{comp.description}</p>
                <button
                  type="button"
                  onClick={() => {
                    setEntryCompId(comp.id);
                    setEntryBookId(books[0]?.id ?? null);
                  }}
                  className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer"
                >
                  Enter a Manuscript
                </button>

                {entryCompId === comp.id && (
                  <form onSubmit={handleEnterCompetition} className="mt-4 pt-4 border-t border-[#E5DDD0] dark:border-[#332B25] space-y-3">
                    <select
                      required
                      value={entryBookId ?? ''}
                      onChange={(e) => setEntryBookId(Number(e.target.value))}
                      className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs"
                    >
                      <option value="">Select one of your books...</option>
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>{b.title} ({b.status})</option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={entryStatement}
                      onChange={(e) => setEntryStatement(e.target.value)}
                      placeholder="Brief author statement for judges..."
                      className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs"
                    />
                    <div className="flex gap-2">
                      <button type="submit" className="rounded bg-[#6B4423] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        Confirm Entry
                      </button>
                      <button type="button" onClick={() => setEntryCompId(null)} className="text-xs text-[#7C7064] cursor-pointer">
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
