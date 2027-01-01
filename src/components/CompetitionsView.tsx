import { useState, useEffect, useCallback } from 'react';
import { Award, Calendar } from 'lucide-react';
import { authFetch, optionalAuthFetch } from '../lib/firebase.ts';
import type { CompetitionItem, CompetitionSubmissionItem, UserProfile } from '../types.ts';

interface CompetitionsViewProps {
  user: UserProfile | null;
  onNavigateWriter: () => void;
  onStartReading: (bookId: number) => void;
  onRequireAuth: () => void;
}

export function CompetitionsView({
  user,
  onNavigateWriter,
  onStartReading,
  onRequireAuth,
}: CompetitionsViewProps) {
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CompetitionItem | null>(null);
  const [submissions, setSubmissions] = useState<CompetitionSubmissionItem[]>([]);
  const [notice, setNotice] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/competitions');
      const data = await res.json();
      setCompetitions(data.competitions || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const openCompetition = async (id: number) => {
    const res = await optionalAuthFetch(`/api/competitions/${id}`);
    const data = await res.json();
    if (res.ok) {
      setSelected(data.competition);
      setSubmissions(data.submissions || []);
    }
  };

  const publishWinner = async (compId: number, winnerSubId: number) => {
    const res = await authFetch(`/api/admin/competitions/${compId}/publish-results`, {
      method: 'POST',
      body: JSON.stringify({ winnerSubmissionId: winnerSubId }),
    });
    if (res.ok) {
      setNotice('Competition results published and winner notified.');
      await openCompetition(compId);
      await loadList();
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-2xl mb-10">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Fellowships & Prizes
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          Writing Competitions
        </h1>
        <p className="mt-2 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
          Submit manuscripts to judged literary awards across fiction, poetry, and essays. Winning works receive permanent archival distinction.
        </p>
      </div>

      {notice && (
        <div className="mb-6 rounded-md border border-[#A67C37]/50 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-2.5 text-xs text-[#533319] dark:text-[#E5C687]">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#7C7064]">Loading competitions...</p>
      ) : competitions.length === 0 ? (
        <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] px-6 py-14 text-center">
          <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
            No active competitions yet
          </p>
          <p className="mt-2 font-reading text-sm text-[#7C7064] dark:text-[#988B7F]">
            New literary fellowships and prizes can be created from the Admin Control Centre.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
          {competitions.map((comp) => (
            <div
              key={comp.id}
              className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-6 flex flex-col justify-between space-y-5"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[#7C7064]">
                  <span>{comp.category}</span>
                  <span className="font-semibold uppercase tracking-wider text-[#6B4423] dark:text-[#D4AE6A]">
                    {comp.status}
                  </span>
                </div>
                <h2 className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">{comp.title}</h2>
                <p className="font-reading text-sm leading-relaxed text-[#5C5248] dark:text-[#C6BAB0]">
                  {comp.description}
                </p>
                <p className="text-xs text-[#7C7064] flex items-center gap-1.5 pt-1">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Deadline: {new Date(comp.deadline).toLocaleDateString()} · {comp.entryCount} entries · {comp.judgeCount} judges</span>
                </p>
                {comp.resultsPublished && comp.winnerBookTitle && (
                  <div className="pt-2 flex items-center gap-2 text-xs font-semibold text-[#6B4423] dark:text-[#D4AE6A]">
                    <Award className="h-4 w-4" />
                    <span>Winner: {comp.winnerBookTitle} by {comp.winnerAuthorName}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openCompetition(comp.id)}
                  className="rounded-md border border-[#D8CEC0] dark:border-[#3D332C] px-4 py-2 text-xs font-semibold hover:border-[#6B4423] cursor-pointer"
                >
                  Details & Entries
                </button>
                {comp.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => (user ? onNavigateWriter() : onRequireAuth())}
                    className="rounded-md bg-[#6B4423] dark:bg-[#C89F5C] px-4 py-2 text-xs font-semibold text-[#FAF7F2] dark:text-[#1A1410] cursor-pointer"
                  >
                    Submit via Studio
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <section className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-8 space-y-6">
          <div className="border-b border-[#E5DDD0] dark:border-[#2C2520] pb-4">
            <p className="text-xs text-[#7C7064]">{selected.category} · {selected.status}</p>
            <h3 className="mt-1 font-display text-3xl text-[#1F1A17] dark:text-[#F2ECE3]">{selected.title}</h3>
            <p className="mt-3 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
              <strong>Eligibility:</strong> {selected.eligibility}
            </p>
            {selected.prizeDescription && (
              <p className="mt-1 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
                <strong>Prize & Recognition:</strong> {selected.prizeDescription}
              </p>
            )}
            {selected.judges && selected.judges.length > 0 && (
              <p className="mt-1 text-sm text-[#5C5248] dark:text-[#C6BAB0]">
                <strong>Panel of Judges:</strong> {selected.judges.map((j) => j.displayName).join(', ')}
              </p>
            )}
          </div>

          <div>
            <h4 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3] mb-4">
              Visible Entries ({submissions.length})
            </h4>
            {submissions.length === 0 ? (
              <p className="text-sm text-[#7C7064]">
                Submissions remain confidential until judging concludes or results are published.
              </p>
            ) : (
              <div className="space-y-3">
                {submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EFE8DC] dark:border-[#2C2520] pb-3"
                  >
                    <div>
                      <p className="font-display text-lg text-[#1F1A17] dark:text-[#F2ECE3]">
                        {sub.bookTitle} {sub.status === 'winner' ? '— Winner' : ''}
                      </p>
                      <p className="text-xs text-[#7C7064]">
                        By {sub.writerName}
                        {sub.avgScore !== null ? ` · Score: ${sub.avgScore} / 100` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => onStartReading(sub.bookId)}
                        className="font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                      >
                        Read Entry
                      </button>
                      {user?.role === 'admin' && !selected.resultsPublished && (
                        <button
                          type="button"
                          onClick={() => publishWinner(selected.id, sub.id)}
                          className="rounded bg-[#6B4423] px-3 py-1 text-white font-semibold cursor-pointer"
                        >
                          Declare Winner
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
