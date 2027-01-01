import { useState, useEffect, useCallback } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { BookOpen, Check, Star, Trash2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { BookSummary, CompetitionItem } from '../types.ts';

interface AdminDashboardProps {
  onStartReading: (bookId: number) => void;
  onRefreshCatalog: () => void;
}

interface AdminUserRow {
  id: number;
  email: string;
  displayName: string;
  role: string;
  status: string;
  country: string;
  isFeaturedAuthor: boolean;
  bookCount: number;
  createdAt: string;
}

interface AdminReportRow {
  id: number;
  targetType: string;
  targetId: number;
  reason: string;
  status: string;
  adminNote: string | null;
  reporterName: string;
  createdAt: string;
}

interface JudgeInvitationRow {
  id: number;
  email: string;
  competitionId: number | null;
  competitionTitle: string | null;
  note: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
  acceptedAt: string | null;
}

export function AdminDashboard({ onStartReading, onRefreshCatalog }: AdminDashboardProps) {
  const [tab, setTab] = useState<'overview' | 'publications' | 'users' | 'moderation' | 'competitions'>('overview');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [activity, setActivity] = useState<{ date: string; sessions: number; minutes: number }[]>([]);
  const [genres, setGenres] = useState<{ genre: string; count: number; reads: number }[]>([]);
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [judgeInvitations, setJudgeInvitations] = useState<JudgeInvitationRow[]>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [notice, setNotice] = useState('');

  const [rejectingBookId, setRejectingBookId] = useState<number | null>(null);
  const [rejectFeedback, setRejectFeedback] = useState('');
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<number | null>(null);
  const [deletingBookId, setDeletingBookId] = useState<number | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  // Invite judge state
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteCompetitionId, setInviteCompetitionId] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [inviting, setInviting] = useState(false);

  // Create competition state
  const [compTitle, setCompTitle] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [compElig, setCompElig] = useState('');
  const [compCat, setCompCat] = useState('Literary Fiction');
  const [compPrize, setCompPrize] = useState('');
  const [compDeadline, setCompDeadline] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [ovRes, bRes, uRes, iRes, rRes, cRes] = await Promise.all([
        authFetch('/api/admin/overview'),
        authFetch('/api/admin/books'),
        authFetch('/api/admin/users'),
        authFetch('/api/admin/judge-invitations'),
        authFetch('/api/admin/reports'),
        fetch('/api/competitions'),
      ]);
      if (ovRes.ok) {
        const ov = await ovRes.json();
        setStats(ov.stats || {});
        setActivity(ov.activity || []);
        setGenres(ov.genres || []);
      }
      if (bRes.ok) setBooks((await bRes.json()).books || []);
      if (uRes.ok) setUsersList((await uRes.json()).users || []);
      if (iRes.ok) setJudgeInvitations((await iRes.json()).invitations || []);
      if (rRes.ok) setReports((await rRes.json()).reports || []);
      if (cRes.ok) setCompetitions((await cRes.json()).competitions || []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleBookDecision = async (bookId: number, decision: 'publish' | 'reject' | 'toggle_featured', feedback?: string) => {
    const res = await authFetch(`/api/admin/books/${bookId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, feedback }),
    });
    if (res.ok) {
      setNotice('Publication updated.');
      setRejectingBookId(null);
      setRejectFeedback('');
      await loadAll();
      onRefreshCatalog();
    }
  };

  const handleDeleteBook = async (book: BookSummary) => {
    setDeletingBookId(book.id);
    setNotice('');
    try {
      const trimmedReason = deleteReason.trim();
      const res = await authFetch(`/api/books/${book.id}`, {
        method: 'DELETE',
        body: trimmedReason ? JSON.stringify({ reason: trimmedReason }) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data.error || 'Could not delete manuscript.');
        return;
      }
      setConfirmDeleteBookId(null);
      setDeleteReason('');
      if (rejectingBookId === book.id) {
        setRejectingBookId(null);
        setRejectFeedback('');
      }
      if (book.authorId && data.emailStatus === 'sent') {
        setNotice(`"${book.title}" has been deleted. The writer was notified by email and in-app alert.`);
      } else if (data.emailStatus === 'not_configured') {
        setNotice(`"${book.title}" has been deleted. An in-app alert was sent to the writer (email sending requires RESEND_API_KEY in Secrets).`);
      } else if (data.emailStatus === 'failed') {
        setNotice(`"${book.title}" has been deleted. An in-app alert was sent to the writer, though the email could not be delivered.`);
      } else {
        setNotice(`"${book.title}" has been permanently deleted.`);
      }
      await loadAll();
      onRefreshCatalog();
    } finally {
      setDeletingBookId(null);
    }
  };

  const handleMonetization = async (book: BookSummary, tier: 'free' | 'subscription' | 'paid') => {
    const res = await authFetch(`/api/admin/books/${book.id}/monetization`, {
      method: 'PATCH',
      body: JSON.stringify({
        monetizationTier: tier,
        priceCents: tier === 'paid' ? 499 : 0,
        royaltyPercent: 70,
        sponsorName: book.sponsorName,
      }),
    });
    if (res.ok) {
      setNotice(`Access tier updated for "${book.title}".`);
      await loadAll();
    }
  };

  const handleUserUpdate = async (userId: number, patch: Partial<AdminUserRow>) => {
    const res = await authFetch(`/api/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setNotice('User account updated.');
      await loadAll();
    } else {
      setNotice(data.error || 'Could not update user account.');
    }
  };

  const handleInviteJudge = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setNotice('');
    try {
      const res = await authFetch('/api/admin/judge-invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          competitionId: inviteCompetitionId ? Number(inviteCompetitionId) : null,
          note: inviteNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(data.error || 'Unable to send judge invitation.');
        return;
      }
      setNotice(
        data.upgradedImmediately
          ? `${inviteEmail.trim()} already has an account and has been upgraded to Judge immediately.`
          : `Invitation recorded for ${inviteEmail.trim()}. Their account will automatically upgrade to Judge when they sign in.`,
      );
      setInviteEmail('');
      setInviteCompetitionId('');
      setInviteNote('');
      await loadAll();
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (inviteId: number) => {
    const res = await authFetch(`/api/admin/judge-invitations/${inviteId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setNotice('Judge invitation revoked.');
      await loadAll();
    } else {
      setNotice('Could not revoke invitation.');
    }
  };

  const handleModerateReport = async (reportId: number, action: 'dismiss' | 'remove_content') => {
    const res = await authFetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      setNotice(action === 'remove_content' ? 'Content removed and report resolved.' : 'Report dismissed.');
      await loadAll();
    }
  };

  const handleCreateCompetition = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/competitions', {
      method: 'POST',
      body: JSON.stringify({
        title: compTitle,
        description: compDesc,
        eligibility: compElig,
        category: compCat,
        prizeDescription: compPrize,
        deadline: compDeadline,
      }),
    });
    if (res.ok) {
      setCompTitle('');
      setCompDesc('');
      setCompElig('');
      setCompPrize('');
      setCompDeadline('');
      setNotice('Competition created.');
      await loadAll();
    }
  };

  const handleAssignJudge = async (compId: number, judgeId: number) => {
    const res = await authFetch(`/api/admin/competitions/${compId}/judges`, {
      method: 'POST',
      body: JSON.stringify({ judgeId }),
    });
    if (res.ok) {
      setNotice('Judge assigned to competition.');
      await loadAll();
    }
  };

  const judgesList = usersList.filter((u) => u.role === 'judge' || u.role === 'admin');

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Editorial Administration
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          Admin Control Centre
        </h1>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DDD0] dark:border-[#2C2520] pb-4 mb-8">
        {([
          { id: 'overview', label: 'Overview & Analytics' },
          { id: 'publications', label: `Publications (${books.filter((b) => b.status === 'pending').length} pending)` },
          { id: 'users', label: 'Users & Roles' },
          { id: 'moderation', label: `Moderation (${reports.filter((r) => r.status === 'open').length})` },
          { id: 'competitions', label: 'Competitions' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
                : 'text-[#5C5248] dark:text-[#C6BAB0] hover:bg-[#EFE8DC] dark:hover:bg-[#231D19]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-6 rounded-md border border-[#A67C37]/50 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-2.5 text-xs text-[#533319] dark:text-[#E5C687]">
          {notice}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { label: 'Total Users', val: stats.totalUsers ?? 0 },
              { label: 'Readers', val: stats.readers ?? 0 },
              { label: 'Writers', val: stats.writers ?? 0 },
              { label: 'Published Books', val: stats.publishedBooks ?? 0 },
              { label: 'Pending Submissions', val: stats.pendingBooks ?? 0 },
              { label: 'Total Reading Visits', val: (stats.totalReads ?? 0).toLocaleString() },
              { label: 'Competitions', val: stats.competitionCount ?? 0 },
              { label: 'Open Reports', val: stats.openReports ?? 0 },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5"
              >
                <p className="text-xs text-[#7C7064]">{kpi.label}</p>
                <p className="mt-1 font-display text-3xl text-[#1F1A17] dark:text-[#F2ECE3] tabular-nums">
                  {kpi.val}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6">
              <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3] mb-4">
                Daily Reading Activity (Minutes)
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activity}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5DDD0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d) => String(d).slice(5)} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="minutes" fill="#6B4423" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6">
              <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3] mb-4">
                Readership by Genre
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={genres} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5DDD0" opacity={0.4} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="genre" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="reads" fill="#A67C37" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PUBLICATIONS */}
      {tab === 'publications' && (
        <div className="space-y-4">
          {books.length === 0 ? (
            <p className="text-sm text-[#7C7064]">No manuscripts submitted yet.</p>
          ) : (
            books.map((book) => (
              <div
                key={book.id}
                className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-[#7C7064]">
                      {book.status.toUpperCase()} · {book.genre} · {book.authorName} · {book.chapterCount ?? 0} chapters
                    </p>
                    <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">{book.title}</h3>
                    <p className="mt-1 text-xs text-[#5C5248] dark:text-[#C6BAB0] max-w-2xl">{book.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onStartReading(book.id)}
                      className="inline-flex items-center gap-1 rounded border border-[#D8CEC0] dark:border-[#3D332C] px-3 py-1.5 text-xs cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Inspect</span>
                    </button>
                    {book.status !== 'published' && (
                      <button
                        type="button"
                        onClick={() => handleBookDecision(book.id, 'publish')}
                        className="inline-flex items-center gap-1 rounded bg-[#6B4423] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve & Publish</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteBookId(null);
                        setRejectingBookId(book.id);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#7A3528]/40 px-3 py-1.5 text-xs text-[#7A3528] dark:text-[#E5A092] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBookDecision(book.id, 'toggle_featured')}
                      className={`inline-flex items-center gap-1 rounded border px-3 py-1.5 text-xs cursor-pointer ${
                        book.isFeatured ? 'border-[#A67C37] text-[#A67C37]' : 'border-[#D8CEC0] dark:border-[#3D332C]'
                      }`}
                    >
                      <Star className={`h-3.5 w-3.5 ${book.isFeatured ? 'fill-current' : ''}`} />
                      <span>{book.isFeatured ? 'Featured' : 'Feature'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingBookId(null);
                        setDeleteReason('');
                        setConfirmDeleteBookId((prev) => (prev === book.id ? null : book.id));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#7A3528]/40 px-3 py-1.5 text-xs text-[#7A3528] dark:text-[#E5A092] hover:bg-[#F9EFEC] dark:hover:bg-[#2B1B18] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EFE8DC] dark:border-[#2E2621] text-xs">
                  <span className="text-[#7C7064]">Access Tier:</span>
                  {(['free', 'subscription', 'paid'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => handleMonetization(book, tier)}
                      className={`capitalize px-2 py-0.5 rounded border cursor-pointer ${
                        book.monetizationTier === tier
                          ? 'border-[#6B4423] bg-[#6B4423]/10 text-[#6B4423] dark:text-[#D4AE6A]'
                          : 'border-transparent text-[#7C7064]'
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>

                {rejectingBookId === book.id && (
                  <div className="pt-2 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={rejectFeedback}
                      onChange={(e) => setRejectFeedback(e.target.value)}
                      placeholder="Provide editorial feedback explaining why revisions are needed..."
                      className="flex-1 rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleBookDecision(book.id, 'reject', rejectFeedback)}
                      className="rounded bg-[#7A3528] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Send Rejection
                    </button>
                  </div>
                )}

                {confirmDeleteBookId === book.id && (
                  <div className="space-y-2.5 rounded-md border border-[#7A3528]/35 bg-[#F9EFEC] dark:bg-[#2B1B18] px-3.5 py-3 text-xs text-[#7A3528] dark:text-[#E7A396]">
                    <p>
                      Permanently delete &ldquo;{book.title}&rdquo; by {book.authorName}? The writer will receive an alert and email notification.
                    </p>
                    <input
                      type="text"
                      value={deleteReason}
                      onChange={(e) => setDeleteReason(e.target.value)}
                      placeholder="Optional note or reason to include in the alert & email..."
                      className="w-full rounded border border-[#7A3528]/30 bg-white/80 dark:bg-[#1E1513] px-3 py-1.5 text-xs text-[#1F1A17] dark:text-[#F2ECE3] focus:outline-none"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteBookId(null);
                          setDeleteReason('');
                        }}
                        disabled={deletingBookId === book.id}
                        className="rounded border border-[#7A3528]/30 px-2.5 py-1 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-60"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBook(book)}
                        disabled={deletingBookId === book.id}
                        className="rounded bg-[#7A3528] px-3 py-1 font-semibold text-white hover:bg-[#5E281E] cursor-pointer disabled:opacity-60"
                      >
                        {deletingBookId === book.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleInviteJudge}
              className="lg:col-span-5 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-3"
            >
              <div>
                <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
                  Invite a Literary Judge
                </h3>
                <p className="mt-1 text-xs text-[#7C7064] dark:text-[#988B7F]">
                  Existing members are upgraded immediately. New invitees are automatically given the Judge Dashboard when they sign in with this email.
                </p>
              </div>
              <input
                required
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Judge email address"
                className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs"
              />
              <select
                value={inviteCompetitionId}
                onChange={(e) => setInviteCompetitionId(e.target.value)}
                className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs"
              >
                <option value="">Assign to competition later (optional)</option>
                {competitions.map((comp) => (
                  <option key={comp.id} value={comp.id}>
                    {comp.title}
                  </option>
                ))}
              </select>
              <input
                value={inviteNote}
                onChange={(e) => setInviteNote(e.target.value)}
                placeholder="Optional note (e.g. Poetry panel)"
                className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={inviting}
                className="w-full rounded-md bg-[#6B4423] dark:bg-[#C89F5C] py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] hover:bg-[#533319] dark:hover:bg-[#D8B372] cursor-pointer disabled:opacity-60"
              >
                {inviting ? 'Saving Invitation...' : 'Invite Judge'}
              </button>
            </form>

            <div className="lg:col-span-7 overflow-x-auto rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916]">
              <div className="px-4 py-3 border-b border-[#E5DDD0] dark:border-[#332B25]">
                <h3 className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">
                  Judge Invitations
                </h3>
              </div>
              {judgeInvitations.length === 0 ? (
                <p className="px-4 py-6 text-xs text-[#7C7064]">
                  No judge invitations sent yet.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EFE8DC] dark:border-[#2C2520] text-[#7C7064]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Email</th>
                      <th className="px-4 py-2.5 font-medium">Competition</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DC] dark:divide-[#2C2520]">
                    {judgeInvitations.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-4 py-2.5 text-[#1F1A17] dark:text-[#F2ECE3]">
                          <div>{inv.email}</div>
                          {inv.note && <div className="text-[11px] text-[#7C7064]">{inv.note}</div>}
                        </td>
                        <td className="px-4 py-2.5 text-[#7C7064]">
                          {inv.competitionTitle || 'General panel'}
                        </td>
                        <td className="px-4 py-2.5 capitalize text-[#5C5248] dark:text-[#C6BAB0]">
                          {inv.status}
                        </td>
                        <td className="px-4 py-2.5">
                          {inv.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-[#7A3528] dark:text-[#E5A092] hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          ) : (
                            <span className="text-[#7C7064]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5DDD0] dark:border-[#332B25] text-[#7C7064]">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium tabular-nums">Books</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DC] dark:divide-[#2C2520]">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-[#1F1A17] dark:text-[#F2ECE3]">{u.displayName}</td>
                    <td className="px-4 py-3 text-[#7C7064]">{u.email}</td>
                    <td className="px-4 py-3">
                      {u.role === 'admin' ? (
                        <span className="font-medium text-[#6B4423] dark:text-[#D4AE6A]">
                          Administrator
                        </span>
                      ) : (
                        <select
                          value={u.role}
                          onChange={(e) => handleUserUpdate(u.id, { role: e.target.value })}
                          className="rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-2 py-1 text-xs"
                        >
                          <option value="reader">Reader</option>
                          <option value="writer">Writer</option>
                          <option value="judge">Judge</option>
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3 capitalize">{u.status}</td>
                    <td className="px-4 py-3 tabular-nums">{u.bookCount}</td>
                    <td className="px-4 py-3 space-x-3">
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUserUpdate(u.id, { status: u.status === 'active' ? 'suspended' : 'active' })
                          }
                          className="text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Restore'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUserUpdate(u.id, { isFeaturedAuthor: !u.isFeaturedAuthor })}
                        className="text-[#5C5248] dark:text-[#C6BAB0] hover:underline cursor-pointer"
                      >
                        {u.isFeaturedAuthor ? 'Unfeature' : 'Feature'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODERATION */}
      {tab === 'moderation' && (
        <div className="space-y-4">
          {reports.length === 0 ? (
            <p className="text-sm text-[#7C7064]">No reports in queue.</p>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5"
              >
                <div>
                  <p className="text-xs text-[#7C7064]">
                    {rep.status.toUpperCase()} · {rep.targetType} #{rep.targetId} · Reported by {rep.reporterName}
                  </p>
                  <p className="mt-1 text-sm text-[#1F1A17] dark:text-[#F2ECE3]">{rep.reason}</p>
                </div>
                {rep.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleModerateReport(rep.id, 'remove_content')}
                      className="rounded bg-[#7A3528] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Remove Content
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModerateReport(rep.id, 'dismiss')}
                      className="rounded border border-[#D8CEC0] dark:border-[#3D332C] px-3 py-1.5 text-xs cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* COMPETITIONS */}
      {tab === 'competitions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form onSubmit={handleCreateCompetition} className="lg:col-span-5 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 space-y-4 h-fit">
            <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">Create Competition</h3>
            <input required value={compTitle} onChange={(e) => setCompTitle(e.target.value)} placeholder="Competition title" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <input required value={compCat} onChange={(e) => setCompCat(e.target.value)} placeholder="Category (e.g. Poetry)" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <textarea required rows={3} value={compDesc} onChange={(e) => setCompDesc(e.target.value)} placeholder="Description" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <input required value={compElig} onChange={(e) => setCompElig(e.target.value)} placeholder="Eligibility requirements" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <input value={compPrize} onChange={(e) => setCompPrize(e.target.value)} placeholder="Prize / fellowship details" className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <input required type="date" value={compDeadline} onChange={(e) => setCompDeadline(e.target.value)} className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm" />
            <button type="submit" className="w-full rounded-md bg-[#6B4423] py-2.5 text-xs font-semibold text-white cursor-pointer">
              Publish Competition
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {competitions.map((comp) => (
              <div key={comp.id} className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-3">
                <p className="text-xs text-[#7C7064]">
                  {comp.category} · {comp.status} · {comp.entryCount} entries · {comp.judgeCount} judges
                </p>
                <h4 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">{comp.title}</h4>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val) handleAssignJudge(comp.id, val);
                    }}
                    className="rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-2.5 py-1.5 text-xs"
                  >
                    <option value="">Assign judge...</option>
                    {judgesList.map((j) => (
                      <option key={j.id} value={j.id}>{j.displayName} ({j.role})</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
