import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCode2,
  GitCommitHorizontal,
  Mic,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';
import { RadarChart } from './RadarChart';

interface SubmissionTrackerViewProps {
  submission: SubmissionItem;
  passportIsPublic: boolean | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onBackToDashboard: () => void;
  onUpdateSubmission: (updated: SubmissionItem) => void;
  onUpdatePassportPrivacy: (action: 'publish' | 'hide' | 'remove') => Promise<void>;
  onStartQuiz: () => void;
  onStartSpeaking: () => void;
  onOpenPassport: (passportId: string) => void;
}

type TrackerTab = 'codeprint' | 'report';

const PIPELINE_STAGES = [
  'Submitted',
  'Analysed',
  'Quiz',
  'Speaking',
  'Review',
  'Verified',
] as const;

export function SubmissionTrackerView({
  submission,
  passportIsPublic,
  darkMode,
  onToggleTheme,
  onBackToDashboard,
  onUpdateSubmission,
  onUpdatePassportPrivacy,
  onStartQuiz,
  onStartSpeaking,
  onOpenPassport,
}: SubmissionTrackerViewProps) {
  const [tab, setTab] = useState<TrackerTab>('codeprint');
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [appealText, setAppealText] = useState(submission.appealText ?? '');
  const [appealSubmitting, setAppealSubmitting] = useState(false);
  const [appealMsg, setAppealMsg] = useState<string | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const stageDone: Record<(typeof PIPELINE_STAGES)[number], boolean> = {
    Submitted: true,
    Analysed: Boolean(submission.codePrint),
    Quiz: submission.quizSubmitted,
    Speaking: typeof submission.speakingScore === 'number',
    Review: typeof submission.peerReviewScore === 'number',
    Verified: submission.status === 'Verified',
  };

  async function handleRetryAnalysis() {
    setRetrying(true);
    setRetryError(null);
    try {
      const res = await apiRequest<{ submission: SubmissionItem }>(
        `/api/submissions/${submission.id}/retry-analysis`,
        { method: 'POST' }
      );
      onUpdateSubmission(res.submission);
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Retry failed.');
    } finally {
      setRetrying(false);
    }
  }

  async function handleSubmitAppeal(e: React.FormEvent) {
    e.preventDefault();
    setAppealSubmitting(true);
    setAppealMsg(null);
    try {
      const res = await apiRequest<{ submission: SubmissionItem }>(
        `/api/submissions/${submission.id}/appeal`,
        { method: 'POST', body: { appealText } }
      );
      onUpdateSubmission(res.submission);
      setAppealMsg('Appeal explanation submitted for reviewer inspection.');
    } catch (err) {
      setAppealMsg(err instanceof Error ? err.message : 'Failed to submit appeal.');
    } finally {
      setAppealSubmitting(false);
    }
  }

  async function handlePrivacy(action: 'publish' | 'hide' | 'remove') {
    setPrivacyBusy(true);
    try {
      await onUpdatePassportPrivacy(action);
    } finally {
      setPrivacyBusy(false);
    }
  }

  const files = submission.codePrint?.files ?? [];
  const selectedFile = files[selectedFileIndex] ?? files[0];
  const langEntries = Object.entries(submission.codePrint?.languages ?? {});
  const totalLangBytes = langEntries.reduce((sum, [, v]) => sum + v, 0);

  const pillars: Array<{
    label: string;
    weight: string;
    value: number | undefined;
  }> = [
    { label: 'Peer Review', weight: '40%', value: submission.peerReviewScore },
    { label: 'Repository Quiz', weight: '25%', value: submission.quizScore },
    {
      label: 'GitHub CodePrint',
      weight: '20%',
      value: submission.codePrint?.averageScore,
    },
    { label: 'Speaking', weight: '15%', value: submission.speakingScore },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        backLabel="Dashboard"
        onBack={onBackToDashboard}
        title={`${submission.challengeTitle} · Tracker`}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-6">
        {/* Top Snapshot & 6-Stage Stepper */}
        <section className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-5 anim-enter">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold">
                <span
                  className={`px-3 py-1 rounded-full ${
                    submission.status === 'Verified'
                      ? 'bg-verified text-on-verified'
                      : submission.status === 'Flagged' || submission.status === 'Analysis failed'
                      ? 'bg-flagged text-on-flagged'
                      : 'bg-accent text-on-accent'
                  }`}
                >
                  Status: {submission.status}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <GitCommitHorizontal className="w-4 h-4" aria-hidden="true" />
                  {submission.resolvedSha}
                </span>
              </div>
              <h1 className="font-headline text-[22px] lg:text-[26px] font-bold truncate">
                {submission.repoUrl.replace('https://github.com/', '')}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {submission.codePrint && !submission.quizSubmitted && (
                <button
                  type="button"
                  onClick={onStartQuiz}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Start Repository Quiz</span>
                </button>
              )}
              {submission.codePrint &&
                submission.quizSubmitted &&
                typeof submission.speakingScore !== 'number' && (
                  <button
                    type="button"
                    onClick={onStartSpeaking}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>Start Speaking Round</span>
                  </button>
                )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {PIPELINE_STAGES.map((stage, idx) => {
              const done = stageDone[stage];
              return (
                <div
                  key={stage}
                  className={`px-3.5 py-2.5 rounded-lg border flex items-center gap-2 text-[13px] font-semibold ${
                    done
                      ? 'bg-verified-container/70 dark:bg-dark-primary-container/60 border-verified/30 text-on-verified-container dark:text-dark-on-primary-container'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <span className="font-mono text-[11px] opacity-75">0{idx + 1}</span>
                  )}
                  <span className="truncate">{stage}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* GitHub Analysis Failure Banner with Retry */}
        {submission.status === 'Analysis failed' && (
          <section
            role="alert"
            className="bg-flagged-container dark:bg-dark-error-container border border-flagged/30 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex flex-col gap-1">
              <div className="font-headline text-[17px] font-semibold text-on-flagged-container dark:text-dark-on-error-container">
                GitHub CodePrint inspection failed
              </div>
              <p className="text-[14px] text-on-flagged-container dark:text-dark-on-error-container">
                {retryError || submission.analysisError || 'Could not inspect repository.'}
              </p>
            </div>
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetryAnalysis}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-flagged text-on-flagged text-[13px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{retrying ? 'Retrying...' : 'Retry Analysis'}</span>
            </button>
          </section>
        )}

        {/* Flagged Alert Banner */}
        {submission.isFlagged && (
          <section className="bg-pending-container/60 dark:bg-dark-surface-container border border-pending/40 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-pending shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <div className="text-[14px] font-semibold">
                  Flagged for Human Review ({submission.flagStatus === 'confirmed' ? 'Confirmed' : 'Pending Review'})
                </div>
                <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {submission.flagReason || 'Integrity check flagged this submission for human inspection. Scores are never zeroed automatically.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTab('report')}
              className="px-4 py-2 rounded-full bg-pending text-on-pending text-[13px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Appeal / Explain Flag
            </button>
          </section>
        )}

        {/* Stage Content Tabs */}
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant self-start">
          <button
            type="button"
            onClick={() => setTab('codeprint')}
            className={`px-5 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer ${
              tab === 'codeprint'
                ? 'bg-light-tertiary text-light-on-tertiary dark:bg-accent dark:text-on-accent'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
          >
            CodePrint &amp; Files
          </button>
          <button
            type="button"
            onClick={() => setTab('report')}
            className={`px-5 py-1.5 rounded-full text-[13px] font-semibold cursor-pointer ${
              tab === 'report'
                ? 'bg-light-tertiary text-light-on-tertiary dark:bg-accent dark:text-on-accent'
                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
            }`}
          >
            Feedback Report &amp; Passport
          </button>
        </div>

        {tab === 'codeprint' && submission.codePrint && (
          <div className="flex flex-col gap-6 anim-enter">
            {/* Radar + Languages + Commits */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col items-center gap-4">
                <div className="w-full flex items-center justify-between">
                  <h2 className="font-headline text-[18px] font-semibold">Six-Axis CodePrint</h2>
                  <span className="font-mono text-[14px] font-semibold tabular-nums text-verified dark:text-dark-primary">
                    Avg {submission.codePrint.averageScore}/100
                  </span>
                </div>
                <RadarChart
                  primary={{
                    label: 'Repository CodePrint',
                    axes: submission.codePrint.axes,
                    strokeColor: '#0F766E',
                    fillColor: 'rgba(15, 118, 110, 0.22)',
                  }}
                />
                <div className="w-full grid grid-cols-2 gap-2 text-[12px] font-mono tabular-nums pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <div>Commit Freq: {submission.codePrint.axes.commitFrequency}</div>
                  <div>Complexity: {submission.codePrint.axes.codeComplexity}</div>
                  <div>Languages: {submission.codePrint.axes.languageDiversity}</div>
                  <div>Debugging: {submission.codePrint.axes.debugging}</div>
                  <div>Collab: {submission.codePrint.axes.collaboration}</div>
                  <div>Consistency: {submission.codePrint.axes.consistency}</div>
                </div>
              </div>

              <div className="lg:col-span-7 flex flex-col gap-6">
                {/* Languages & Skill Match */}
                <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-headline text-[18px] font-semibold">
                      Languages &amp; Skill Match
                    </h2>
                    <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Skill Match: {submission.codePrint.skillMatchPercent}% (shown outside PRI)
                    </span>
                  </div>

                  {langEntries.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {langEntries.map(([lang, bytes]) => {
                        const pct = totalLangBytes > 0 ? Math.round((bytes / totalLangBytes) * 100) : 0;
                        return (
                          <span
                            key={lang}
                            className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-[12px] tabular-nums"
                          >
                            {lang} {pct}%
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-[12px]">
                    {submission.codePrint.matchedSkills.map((sk) => (
                      <span
                        key={sk}
                        className="px-3 py-1 rounded-full bg-verified-container text-on-verified-container font-semibold"
                      >
                        Matched: {sk}
                      </span>
                    ))}
                    {submission.codePrint.missingSkills.map((sk) => (
                      <span
                        key={sk}
                        className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant font-medium"
                      >
                        Not detected: {sk}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Commit Timeline */}
                <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-3">
                  <h2 className="font-headline text-[18px] font-semibold">Recent Commit Timeline</h2>
                  <ul className="flex flex-col gap-2 max-h-56 overflow-y-auto">
                    {submission.codePrint.commits.map((c) => (
                      <li
                        key={c.sha + c.date}
                        className="flex items-start justify-between gap-3 text-[13px] py-1.5 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary mr-2">
                            {c.sha.slice(0, 7)}
                          </span>
                          <span className="break-words">{c.message}</span>
                        </div>
                        <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                          {new Date(c.date).toLocaleDateString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* 14-File Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-headline text-[16px] font-semibold">
                    Read Files ({files.length}/14)
                  </h3>
                  <span className="font-mono text-[12px] tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {submission.codePrint.totalCharsRead.toLocaleString()} / 48,000 ch
                  </span>
                </div>
                <ul className="flex flex-col gap-1">
                  {files.map((f, idx) => (
                    <li key={f.path}>
                      <button
                        type="button"
                        onClick={() => setSelectedFileIndex(idx)}
                        className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-[12px] cursor-pointer ${
                          idx === selectedFileIndex
                            ? 'bg-sage/25 dark:bg-dark-surface-container-high font-semibold'
                            : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="font-mono truncate">{f.path}</span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums shrink-0">
                          {f.chars.toLocaleString()}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-8 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col gap-3">
                {selectedFile ? (
                  <>
                    <div className="flex items-center justify-between border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
                      <span className="font-mono text-[13px] font-medium">
                        {selectedFile.path}
                      </span>
                      <span className="font-mono text-[12px] tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {selectedFile.chars.toLocaleString()} chars
                      </span>
                    </div>
                    <pre className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest font-mono text-[12px] leading-[19px] overflow-x-auto max-h-96">
                      <code>{selectedFile.content}</code>
                    </pre>
                  </>
                ) : (
                  <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No files inspected yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'report' && (
          <div className="flex flex-col gap-6 anim-enter">
            {/* Four Score Bars & Overall PRI */}
            <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-headline text-[20px] font-semibold">
                    Passport Readiness Index &amp; Pillar Breakdown
                  </h2>
                  <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Missing pillars remain Pending; final PRI calculates only once all four components exist.
                  </p>
                </div>
                <div className="px-5 py-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center">
                  <div className="font-mono text-[24px] font-semibold tabular-nums">
                    {typeof submission.pri === 'number' ? `${submission.pri}/100` : 'Pending'}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Final PRI
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pillars.map((p) => (
                  <div
                    key={p.label}
                    className="p-4 rounded-lg bg-light-surface-container-low/60 dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between text-[13px] font-semibold">
                      <span>
                        {p.label} ({p.weight})
                      </span>
                      <span className="font-mono tabular-nums">
                        {typeof p.value === 'number' ? `${p.value}/100` : 'Pending'}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high overflow-hidden">
                      <div
                        className="h-full bg-verified dark:bg-dark-primary transition-all duration-300"
                        style={{ width: `${typeof p.value === 'number' ? p.value : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Feedback Report */}
            <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
              <h2 className="font-headline text-[20px] font-semibold">Feedback Report</h2>
              {!submission.feedbackReport ? (
                <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Feedback report is generated automatically once Peer Review, Repository Quiz, CodePrint, and Speaking are all complete.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  <p className="text-[15px] leading-[22px]">{submission.feedbackReport.summary}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-lg bg-verified-container/40 dark:bg-dark-primary-container/40">
                      <h3 className="font-headline text-[14px] font-semibold mb-2">Strengths</h3>
                      <ul className="list-disc pl-4 flex flex-col gap-1 text-[13px]">
                        {submission.feedbackReport.strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-lg bg-pending-container/40 dark:bg-dark-surface-container-low">
                      <h3 className="font-headline text-[14px] font-semibold mb-2">Areas to Improve</h3>
                      <ul className="list-disc pl-4 flex flex-col gap-1 text-[13px]">
                        {submission.feedbackReport.weakAreas.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low">
                      <h3 className="font-headline text-[14px] font-semibold mb-2">Next Steps</h3>
                      <ul className="list-disc pl-4 flex flex-col gap-1 text-[13px]">
                        {submission.feedbackReport.nextSteps.map((n) => (
                          <li key={n}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Flag Appeal Section */}
            {submission.isFlagged && (
              <form
                onSubmit={handleSubmitAppeal}
                className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4"
              >
                <h2 className="font-headline text-[18px] font-semibold">
                  Appeal Flagged Submission
                </h2>
                <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Explain the context behind this flag (for example, looking up documentation or network reconnect). A human reviewer will review your explanation and clear or confirm the flag.
                </p>
                <textarea
                  rows={3}
                  value={appealText}
                  onChange={(e) => setAppealText(e.target.value)}
                  placeholder="Write your explanation for the reviewer..."
                  className="w-full px-4 py-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[14px]"
                />
                {appealMsg && <p className="text-[13px] font-medium">{appealMsg}</p>}
                <button
                  type="submit"
                  disabled={appealSubmitting}
                  className="self-start px-5 py-2.5 rounded-full bg-pending text-on-pending text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {appealSubmitting ? 'Submitting appeal...' : 'Submit Appeal Explanation'}
                </button>
              </form>
            )}

            {/* Passport Privacy Controls */}
            <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <div className="inline-flex items-center gap-2 font-headline text-[18px] font-semibold">
                  <ShieldCheck className="w-5 h-5 text-verified dark:text-dark-primary" aria-hidden="true" />
                  <span>HireLens Passport Privacy</span>
                </div>
                <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {passportIsPublic === null
                    ? 'Your passport is created once an evaluation is Verified, and starts Private by default.'
                    : passportIsPublic
                    ? 'Public: anyone with your Passport link or QR code can view your verified PRI and CodePrint.'
                    : 'Private: only you can view your Passport until you publish it.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {passportIsPublic !== null && (
                  <button
                    type="button"
                    onClick={() => onOpenPassport(submission.userId)}
                    className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
                  >
                    Preview Passport
                  </button>
                )}
                {passportIsPublic !== true ? (
                  <button
                    type="button"
                    disabled={privacyBusy || submission.status !== 'Verified'}
                    onClick={() => handlePrivacy('publish')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-verified text-on-verified text-[13px] font-semibold cursor-pointer disabled:opacity-45"
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                    <span>Publish Passport</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={privacyBusy}
                    onClick={() => handlePrivacy('hide')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-pending text-on-pending text-[13px] font-semibold cursor-pointer disabled:opacity-45"
                  >
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                    <span>Hide Passport</span>
                  </button>
                )}
                {passportIsPublic !== null && (
                  <button
                    type="button"
                    disabled={privacyBusy}
                    onClick={() => handlePrivacy('remove')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-flagged-container text-on-flagged-container text-[13px] font-semibold cursor-pointer disabled:opacity-45"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
