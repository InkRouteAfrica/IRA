import { useState, useEffect, useCallback } from 'react';
import { Flag, MessageSquare, Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { BookSummary, DiscussionItem, DiscussionReplyItem, UserProfile } from '../types.ts';

interface CommunityViewProps {
  user: UserProfile | null;
  books: BookSummary[];
  onRequireAuth: () => void;
  onOpenBook: (bookId: number) => void;
}

const CATEGORIES = ['All', 'Announcements', 'Book Discussion', 'Writing Craft', 'General'];

export function CommunityView({ user, books, onRequireAuth, onOpenBook }: CommunityViewProps) {
  const [discussions, setDiscussions] = useState<DiscussionItem[]>([]);
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);

  const [selectedDisc, setSelectedDisc] = useState<DiscussionItem | null>(null);
  const [replies, setReplies] = useState<DiscussionReplyItem[]>([]);
  const [replyText, setReplyText] = useState('');

  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newCat, setNewCat] = useState('General');
  const [newBookId, setNewBookId] = useState('');
  const [newAnnouncement, setNewAnnouncement] = useState(false);
  const [notice, setNotice] = useState('');

  const loadDiscussions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = category !== 'All' ? `?category=${encodeURIComponent(category)}` : '';
      const res = await fetch(`/api/discussions${qs}`);
      const data = await res.json();
      setDiscussions(data.discussions || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => {
    loadDiscussions();
  }, [loadDiscussions]);

  const openThread = async (disc: DiscussionItem) => {
    setSelectedDisc(disc);
    const res = await fetch(`/api/discussions/${disc.id}`);
    const data = await res.json();
    if (res.ok) setReplies(data.replies || []);
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/discussions', {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle,
        body: newBody,
        category: newCat,
        bookId: newBookId ? Number(newBookId) : null,
        isAnnouncement: user.role === 'admin' && newAnnouncement,
      }),
    });
    if (res.ok) {
      setNewOpen(false);
      setNewTitle('');
      setNewBody('');
      setNewBookId('');
      setNewAnnouncement(false);
      setNotice('Discussion published.');
      await loadDiscussions();
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!selectedDisc || !replyText.trim()) return;
    const res = await authFetch(`/api/discussions/${selectedDisc.id}/replies`, {
      method: 'POST',
      body: JSON.stringify({ body: replyText }),
    });
    const data = await res.json();
    if (res.ok && data.reply) {
      setReplies((prev) => [...prev, data.reply]);
      setReplyText('');
      await loadDiscussions();
    }
  };

  const handleReportThread = async (targetId: number) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'discussion', targetId, reason: 'Flagged for moderation review from community forum.' }),
    });
    if (res.ok) setNotice('Discussion reported to administrators.');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
        <div>
          <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
            Literary Commons
          </p>
          <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
            Community Forum
          </h1>
          <p className="mt-2 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
            Join book discussions, craft conversations, author Q&As, and seasonal literary announcements.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (user ? setNewOpen((o) => !o) : onRequireAuth())}
          className="inline-flex items-center gap-2 rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2.5 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer self-start"
        >
          <Plus className="h-4 w-4" />
          <span>Start Discussion</span>
        </button>
      </div>

      {notice && (
        <div className="mb-6 rounded-md border border-[#A67C37]/50 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-2.5 text-xs text-[#533319] dark:text-[#E5C687]">
          {notice}
        </div>
      )}

      {newOpen && (
        <form onSubmit={handleCreateThread} className="mb-8 rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 space-y-4">
          <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">New Discussion Thread</h3>
          <input
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Discussion headline"
            className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={newCat} onChange={(e) => setNewCat(e.target.value)} className="rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm">
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select value={newBookId} onChange={(e) => setNewBookId(e.target.value)} className="rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm">
              <option value="">Link to a book (optional)</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
          </div>
          <textarea
            required
            rows={4}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Share your reflection, reading question, or craft note..."
            className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm"
          />
          {user?.role === 'admin' && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={newAnnouncement} onChange={(e) => setNewAnnouncement(e.target.checked)} />
              <span>Pin as official community announcement</span>
            </label>
          )}
          <div className="flex gap-2">
            <button type="submit" className="rounded bg-[#6B4423] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
              Publish Thread
            </button>
            <button type="button" onClick={() => setNewOpen(false)} className="px-3 py-2 text-xs text-[#7C7064] cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5DDD0] dark:border-[#2C2520] pb-4 mb-8">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              category === c
                ? 'bg-[#6B4423] dark:bg-[#C89F5C] text-[#FAF7F2] dark:text-[#1A1410]'
                : 'text-[#5C5248] dark:text-[#C6BAB0] hover:bg-[#EFE8DC] dark:hover:bg-[#231D19]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 divide-y divide-[#E5DDD0] dark:divide-[#2C2520] border-t border-b border-[#E5DDD0] dark:border-[#2C2520]">
          {loading ? (
            <p className="py-10 text-sm text-[#7C7064]">Loading discussions...</p>
          ) : discussions.length === 0 ? (
            <p className="py-10 text-sm text-[#7C7064]">No discussions in this category yet.</p>
          ) : (
            discussions.map((disc) => (
              <button
                key={disc.id}
                type="button"
                onClick={() => openThread(disc)}
                className={`w-full text-left py-5 px-3 -mx-3 rounded transition-colors cursor-pointer ${
                  selectedDisc?.id === disc.id ? 'bg-[#F4EFE6] dark:bg-[#211B17]' : 'hover:bg-[#F4EFE6]/60 dark:hover:bg-[#1E1916]'
                }`}
              >
                <p className="text-xs text-[#7C7064]">
                  {disc.isAnnouncement ? 'Pinned Announcement · ' : ''}
                  {disc.category} · {disc.authorName}
                  {disc.bookTitle ? ` · Re: ${disc.bookTitle}` : ''}
                </p>
                <h3 className="mt-1 font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">{disc.title}</h3>
                <p className="mt-1.5 font-reading text-sm text-[#5C5248] dark:text-[#B5A99E] line-clamp-2">{disc.body}</p>
                <div className="mt-3 flex items-center gap-3 text-xs text-[#7C7064] tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5" />
                    {disc.replyCount} {disc.replyCount === 1 ? 'reply' : 'replies'}
                  </span>
                  <span>{new Date(disc.createdAt).toLocaleDateString()}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Thread Reader & Reply Pane */}
        <div className="lg:col-span-5">
          {selectedDisc ? (
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 space-y-5 sticky top-24">
              <div>
                <div className="flex items-center justify-between text-xs text-[#7C7064]">
                  <span>{selectedDisc.category}</span>
                  <button
                    type="button"
                    onClick={() => handleReportThread(selectedDisc.id)}
                    className="inline-flex items-center gap-1 hover:text-[#7A3528] cursor-pointer"
                  >
                    <Flag className="h-3 w-3" />
                    <span>Report</span>
                  </button>
                </div>
                <h3 className="mt-1 font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">{selectedDisc.title}</h3>
                <p className="mt-1 text-xs text-[#7C7064]">
                  Started by {selectedDisc.authorName} · {new Date(selectedDisc.createdAt).toLocaleDateString()}
                </p>
                {selectedDisc.bookId && selectedDisc.bookTitle && (
                  <button
                    type="button"
                    onClick={() => onOpenBook(selectedDisc.bookId!)}
                    className="mt-2 text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                  >
                    Open “{selectedDisc.bookTitle}”
                  </button>
                )}
              </div>

              <p className="font-reading text-sm leading-relaxed text-[#4A4139] dark:text-[#D2C7BC] whitespace-pre-line">
                {selectedDisc.body}
              </p>

              <div className="border-t border-[#E5DDD0] dark:border-[#2C2520] pt-4 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#7C7064]">
                  Replies ({replies.length})
                </h4>
                <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
                  {replies.map((r) => (
                    <div key={r.id} className="border-b border-[#EFE8DC] dark:border-[#2C2520] pb-3 last:border-b-0">
                      <p className="text-xs">
                        <strong className="text-[#1F1A17] dark:text-[#F2ECE3]">{r.authorName}</strong>
                        <span className="text-[#7C7064] ml-2">{new Date(r.createdAt).toLocaleDateString()}</span>
                      </p>
                      <p className="mt-1 font-reading text-sm text-[#4A4139] dark:text-[#D2C7BC]">{r.body}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleReply} className="space-y-2">
                  <textarea
                    rows={2}
                    required
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Add your reply to this thread..."
                    className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-1.5 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer"
                  >
                    Post Reply
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-8 text-center text-sm text-[#7C7064]">
              Select a discussion thread to read replies and join the conversation.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
