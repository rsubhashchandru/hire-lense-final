import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  GitCommitHorizontal,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { HireLensUser, PeerReviewItem, SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';

interface ReviewerQueueViewProps {
  user: HireLensUser;
  darkMode: boolean;
  onToggleTheme: () => void;
  onSwitchAccountRole: () => void;
}

type QueueTab = 'pending' | 'third' | 'flagged';

export function ReviewerQueueView({
  user,
  darkMode,
  onToggleTheme,
  onSwitchAccountRole,
}: ReviewerQueueViewProps) {
  const [tab, setTab] = useState<QueueTab>('pending');
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [reviewsBySub, setReviewsBySub] = useState<Record<string, PeerReviewItem[]>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Rubric marks 1-5
  const [correctness, setCorrectness] = useState(4);
  const [structure, setStructure] = useState(4);
  const [documentation, setDocumentation] = useState(4);
  const [edgeCases, setEdgeCases] = useState(4);
  const [innovation, setInnovation] = useState(4);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  async function loadQueue() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        submissions: SubmissionItem[];
        reviewsBySubmission: Record<string, PeerReviewItem[]>;
      }>('/api/reviews/queue');
      setSubmissions(res.submissions);
      setReviewsBySub(res.reviewsBySubmission);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load review queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  const filtered = useMemo(() => {
    return submissions.filter((s) => {
      if (tab === 'flagged') return s.isFlagged || s.status === 'Flagged';
      if (tab === 'third') return s.status === 'Third review' && !s.isFlagged;
      return s.status === 'In review' && !s.isFlagged;
    });
  }, [submissions, tab]);

  const counts = useMemo(
    () => ({
      pending: submissions.filter((s) => s.status === 'In review' && !s.isFlagged).length,
      third: submissions.filter((s) => s.status === 'Third review' && !s.isFlagged).length,
      flagged: submissions.filter((s) => s.isFlagged || s.status === 'Flagged').length,
    }),
    [submissions]
  );

  const selectedSub =
    filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null;

  const liveTotal =
    Math.round(
      ((correctness * 25 +
        structure * 20 +
        documentation * 20 +
        edgeCases * 20 +
        innovation * 15) /
        5) *
        10
    ) / 10;

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSub) return;
    setSubmitting(true);
    setActionMsg(null);
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: {
          submissionId: selectedSub.id,
          correctness,
          structure,
          documentation,
          edgeCases,
          innovation,
          comment,
        },
      });
      setComment('');
      setActionMsg('Peer review saved and PRI recalculated.');
      await loadQueue();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to submit review.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFlagDecision(decision: 'clear' | 'confirm') {
    if (!selectedSub) return;
    setSubmitting(true);
    setActionMsg(null);
    try {
      await apiRequest(`/api/reviews/${selectedSub.id}/flag-decision`, {
        method: 'POST',
        body: { decision },
      });
      setActionMsg(
        decision === 'clear'
          ? 'Flag cleared and submission restored.'
          : 'Integrity flag confirmed.'
      );
      await loadQueue();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to update flag.');
    } finally {
      setSubmitting(false);
    }
  }

  const files = selectedSub?.codePrint?.files ?? [];
  const activeFile = files[selectedFileIdx] ?? files[0];
  const existingReviews = selectedSub ? reviewsBySub[selectedSub.id] ?? [] : [];
  const alreadyReviewedByMe = existingReviews.some((r) => r.reviewerId === user.uid);
  const isSelfSubmission = selectedSub?.userId === user.uid;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        brandTitle="HireLens"
        title={`Reviewer Workspace · ${user.displayName}`}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        rightAction={
          <button
            type="button"
            onClick={onSwitchAccountRole}
            className="px-4 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
          >
            Account
          </button>
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-6">
        {/* Queue Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(
              [
                { id: 'pending', label: `Pending (${counts.pending})` },
                { id: 'third', label: `Third review (${counts.third})` },
                { id: 'flagged', label: `Flagged (${counts.flagged})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setSelectedId(null);
                  setActionMsg(null);
                }}
                className={`px-4 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-light-tertiary text-light-on-tertiary dark:bg-accent dark:text-on-accent'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadQueue}
            className="px-4 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
          >
            Refresh Queue
          </button>
        </div>

        {loading ? (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center">
            Loading review queue...
          </div>
        ) : errorMsg ? (
          <div role="alert" className="bg-flagged-container text-on-flagged-container rounded-xl p-6">
            {errorMsg}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center flex flex-col gap-2">
            <h2 className="font-headline text-[18px] font-semibold">No submissions in this queue</h2>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Submissions appear here after developers complete GitHub CodePrint, Repository Quiz, and Speaking Round.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {/* Queue Picker Strip */}
            <div className="flex flex-wrap gap-2">
              {filtered.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(s.id);
                    setSelectedFileIdx(0);
                    setActionMsg(null);
                  }}
                  className={`px-4 py-2 rounded-xl border text-left cursor-pointer ${
                    selectedSub?.id === s.id
                      ? 'bg-sage/25 dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <div className="text-[13px] font-semibold">{s.challengeTitle}</div>
                  <div className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {s.userName} · Reviews: {s.reviewCount}
                  </div>
                </button>
              ))}
            </div>

            {selectedSub && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Pane: Evidence (Files, Commits, Quiz Result, Speaking Transcript) */}
                <section className="lg:col-span-7 flex flex-col gap-5">
                  <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-headline text-[20px] font-semibold">
                          {selectedSub.challengeTitle}
                        </h2>
                        <div className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center gap-1.5">
                          <GitCommitHorizontal className="w-4 h-4" aria-hidden="true" />
                          {selectedSub.repoUrl.replace('https://github.com/', '')} · {selectedSub.resolvedSha.slice(0, 7)}
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-pending-container text-on-pending-container text-[12px] font-semibold">
                        Quiz {selectedSub.quizScore ?? 'Pending'}% · Speaking {selectedSub.speakingScore ?? 'Pending'}
                      </span>
                    </div>

                    {selectedSub.isFlagged && (
                      <div className="p-4 rounded-lg bg-flagged-container/50 dark:bg-dark-error-container/50 flex flex-col gap-2">
                        <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-on-flagged-container dark:text-dark-on-error-container">
                          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                          {selectedSub.flagReason || 'Flagged submission'}
                        </div>
                        {selectedSub.appealText && (
                          <div className="text-[13px]">
                            <strong>Candidate appeal:</strong> {selectedSub.appealText}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Repository Files */}
                    <div className="flex flex-col gap-2">
                      <h3 className="text-[14px] font-semibold">Repository Files ({files.length})</h3>
                      <div className="flex flex-wrap gap-1.5">
                        {files.map((f, idx) => (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => setSelectedFileIdx(idx)}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-md font-mono text-[11px] border cursor-pointer ${
                              idx === selectedFileIdx
                                ? 'bg-sage/25 border-light-primary dark:border-dark-primary font-semibold'
                                : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-transparent'
                            }`}
                          >
                            <FileCode2 className="w-3 h-3" aria-hidden="true" />
                            {f.path}
                          </button>
                        ))}
                      </div>
                      {activeFile && (
                        <pre className="p-3.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest font-mono text-[11px] leading-[18px] overflow-x-auto max-h-64">
                          <code>{activeFile.content}</code>
                        </pre>
                      )}
                    </div>

                    {/* Speaking Transcripts */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <h3 className="text-[14px] font-semibold">Speaking Transcripts</h3>
                      {selectedSub.speakingItems.length === 0 ? (
                        <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          No speaking transcripts recorded yet.
                        </p>
                      ) : (
                        selectedSub.speakingItems.map((sp) => (
                          <div
                            key={sp.promptId}
                            className="p-3.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low text-[13px] flex flex-col gap-1"
                          >
                            <div className="font-semibold">{sp.question}</div>
                            <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {sp.transcript}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Existing Reviews */}
                    {existingReviews.length > 0 && (
                      <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                        <h3 className="text-[14px] font-semibold">
                          Existing Peer Reviews ({existingReviews.length})
                        </h3>
                        {existingReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low text-[13px] flex justify-between gap-3"
                          >
                            <div>
                              <span className="font-semibold">{rev.reviewerName}:</span> {rev.comment}
                            </div>
                            <span className="font-mono font-semibold tabular-nums shrink-0">
                              {rev.totalScore}/100
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                {/* Right Pane: 5-Criterion Rubric Form */}
                <section className="lg:col-span-5 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-headline text-[20px] font-semibold">Peer Review Rubric</h2>
                    <span className="px-3.5 py-1 rounded-full bg-accent text-on-accent font-mono text-[14px] font-semibold tabular-nums">
                      Total: {liveTotal}/100
                    </span>
                  </div>

                  {isSelfSubmission ? (
                    <div role="alert" className="p-4 rounded-lg bg-flagged-container text-on-flagged-container text-[13px] font-medium">
                      Self-review is blocked: you cannot score or resolve flags on your own submission.
                    </div>
                  ) : (
                    <>
                      {selectedSub.isFlagged && (
                        <div className="p-4 rounded-lg bg-pending-container/50 dark:bg-dark-surface-container-low border border-pending/30 flex flex-col gap-3">
                          <span className="text-[13px] font-semibold">Flag Resolution</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleFlagDecision('clear')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-verified text-on-verified text-[12px] font-semibold cursor-pointer"
                            >
                              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                              Clear Flag
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleFlagDecision('confirm')}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-flagged text-on-flagged text-[12px] font-semibold cursor-pointer"
                            >
                              <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                              Confirm Flag
                            </button>
                          </div>
                        </div>
                      )}

                      {alreadyReviewedByMe ? (
                        <div className="p-4 rounded-lg bg-verified-container/50 text-on-verified-container text-[13px] font-medium inline-flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          You have already submitted a review for this submission.
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitReview} className="flex flex-col gap-4">
                          {(
                            [
                              { label: 'Correctness (25%)', val: correctness, set: setCorrectness },
                              { label: 'Code Structure (20%)', val: structure, set: setStructure },
                              { label: 'Documentation (20%)', val: documentation, set: setDocumentation },
                              { label: 'Edge Cases (20%)', val: edgeCases, set: setEdgeCases },
                              { label: 'Innovation (15%)', val: innovation, set: setInnovation },
                            ] as const
                          ).map((criterion) => (
                            <div key={criterion.label} className="flex items-center justify-between gap-3">
                              <span className="text-[13px] font-semibold">{criterion.label}</span>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((mark) => (
                                  <button
                                    key={mark}
                                    type="button"
                                    onClick={() => criterion.set(mark)}
                                    className={`w-8 h-8 rounded-lg font-mono text-[13px] font-semibold cursor-pointer border ${
                                      criterion.val === mark
                                        ? 'bg-light-tertiary text-light-on-tertiary dark:bg-accent dark:text-on-accent border-transparent'
                                        : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
                                    }`}
                                  >
                                    {mark}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}

                          <label className="flex flex-col gap-1.5">
                            <span className="text-[13px] font-semibold">Reviewer Comment</span>
                            <textarea
                              rows={4}
                              required
                              value={comment}
                              onChange={(e) => setComment(e.target.value)}
                              placeholder="Cite strengths, edge-case gaps, and architectural trade-offs..."
                              className="w-full px-3.5 py-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                            />
                          </label>

                          {actionMsg && (
                            <div className="text-[13px] font-medium text-verified dark:text-dark-primary">
                              {actionMsg}
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={submitting}
                            className="w-full py-3 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[14px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {submitting ? 'Saving review...' : 'Submit Peer Review'}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
