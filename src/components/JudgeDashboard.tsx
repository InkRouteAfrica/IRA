import { useState, useEffect, useCallback } from 'react';
import { BookOpen } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CompetitionItem, CompetitionSubmissionItem } from '../types.ts';

interface JudgeDashboardProps {
  onStartReading: (bookId: number) => void;
}

interface AssignmentGroup {
  competition: CompetitionItem;
  submissions: CompetitionSubmissionItem[];
}

export function JudgeDashboard({ onStartReading }: JudgeDashboardProps) {
  const [assignments, setAssignments] = useState<AssignmentGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSub, setActiveSub] = useState<CompetitionSubmissionItem | null>(null);
  const [craft, setCraft] = useState(20);
  const [originality, setOriginality] = useState(20);
  const [voice, setVoice] = useState(20);
  const [impact, setImpact] = useState(20);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/judge/assignments');
      const data = await res.json();
      if (res.ok) setAssignments(data.assignments || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const openEvaluation = (sub: CompetitionSubmissionItem) => {
    setActiveSub(sub);
    setCraft(sub.myEvaluation?.craftScore ?? 20);
    setOriginality(sub.myEvaluation?.originalityScore ?? 20);
    setVoice(sub.myEvaluation?.voiceScore ?? 20);
    setImpact(sub.myEvaluation?.impactScore ?? 20);
    setFeedback(sub.myEvaluation?.feedback ?? '');
    setNotice('');
  };

  const submitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSub) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await authFetch('/api/judge/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          submissionId: activeSub.id,
          craftScore: craft,
          originalityScore: originality,
          voiceScore: voice,
          impactScore: impact,
          feedback,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save evaluation.');
      setNotice(`Evaluation saved. Updated submission average: ${data.avgScore} / 100.`);
      setActiveSub(null);
      await loadAssignments();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-10">
        <p className="text-xs tracking-[0.18em] uppercase text-[#7C7064] dark:text-[#988B7F]">
          Literary Jury
        </p>
        <h1 className="mt-1 font-display text-4xl font-medium text-[#1F1A17] dark:text-[#F2ECE3]">
          Judge Evaluation Desk
        </h1>
        <p className="mt-2 font-reading text-base text-[#5C5248] dark:text-[#C6BAB0]">
          Read assigned entries in the Digital Reading Room and submit weighted evaluations across craft, originality, voice, and impact.
        </p>
      </div>

      {notice && (
        <div className="mb-6 rounded-md border border-[#A67C37]/50 bg-[#F4EFE6] dark:bg-[#231D19] px-4 py-3 text-sm text-[#533319] dark:text-[#E5C687]">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#7C7064]">Loading assigned competitions...</p>
      ) : assignments.length === 0 ? (
        <div className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-12 text-center">
          <p className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
            No competitions assigned yet
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {assignments.map(({ competition, submissions }) => (
            <section key={competition.id} className="space-y-4">
              <div className="border-b border-[#E5DDD0] dark:border-[#2C2520] pb-3">
                <p className="text-xs text-[#7C7064]">
                  {competition.category} · {competition.status}
                </p>
                <h2 className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">
                  {competition.title}
                </h2>
              </div>

              {submissions.length === 0 ? (
                <p className="text-sm text-[#7C7064]">No submissions received yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-md border border-[#E5DDD0] dark:border-[#332B25] bg-[#FFFFFF] dark:bg-[#1E1916] p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-xl text-[#1F1A17] dark:text-[#F2ECE3]">
                            {sub.bookTitle}
                          </h3>
                          <p className="text-xs text-[#7C7064]">
                            {sub.writerName} · {sub.bookGenre}
                          </p>
                        </div>
                        {sub.avgScore !== null && (
                          <span className="font-display text-lg text-[#6B4423] dark:text-[#D4AE6A] tabular-nums">
                            {sub.avgScore}/100
                          </span>
                        )}
                      </div>
                      {sub.statement && (
                        <p className="font-reading text-sm text-[#5C5248] dark:text-[#C6BAB0] italic">
                          “{sub.statement}”
                        </p>
                      )}
                      <div className="flex items-center gap-4 pt-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onStartReading(sub.bookId)}
                          className="inline-flex items-center gap-1.5 font-semibold text-[#6B4423] dark:text-[#D4AE6A] hover:underline cursor-pointer"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>Read Manuscript</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEvaluation(sub)}
                          className="rounded-md border border-[#D8CEC0] dark:border-[#3D332C] px-3 py-1.5 font-medium hover:border-[#6B4423] cursor-pointer"
                        >
                          {sub.myEvaluation ? 'Update Score' : 'Score Entry'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Evaluation Modal */}
      {activeSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitEvaluation}
            className="w-full max-w-lg rounded-lg border border-[#E5DDD0] dark:border-[#332B25] bg-[#FAF7F2] dark:bg-[#1E1916] p-6 space-y-5 shadow-2xl"
          >
            <div>
              <p className="text-xs text-[#7C7064]">Evaluating Submission</p>
              <h3 className="font-display text-2xl text-[#1F1A17] dark:text-[#F2ECE3]">{activeSub.bookTitle}</h3>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {[
                { label: 'Literary Craft (0–25)', value: craft, set: setCraft },
                { label: 'Originality (0–25)', value: originality, set: setOriginality },
                { label: 'Narrative Voice (0–25)', value: voice, set: setVoice },
                { label: 'Reader Impact (0–25)', value: impact, set: setImpact },
              ].map((crit) => (
                <div key={crit.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span>{crit.label}</span>
                    <span className="font-semibold tabular-nums">{crit.value}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    value={crit.value}
                    onChange={(e) => crit.set(Number(e.target.value))}
                    className="w-full accent-[#6B4423]"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-between border-t border-b border-[#E5DDD0] dark:border-[#332B25] py-3 text-sm font-medium">
              <span>Total Score</span>
              <span className="font-display text-xl text-[#6B4423] dark:text-[#D4AE6A] tabular-nums">
                {craft + originality + voice + impact} / 100
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Editorial Feedback</label>
              <textarea
                required
                rows={4}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Provide constructive commentary for the writer and jury archive..."
                className="w-full rounded border border-[#DCD2C4] dark:border-[#3A312A] bg-transparent px-3 py-2 text-sm focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveSub(null)}
                className="px-4 py-2 text-xs text-[#7C7064] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-[#6B4423] px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {saving ? 'Saving...' : 'Submit Evaluation'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
