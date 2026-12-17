import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Rocket } from 'lucide-react';
import type { ChallengeItem, SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';

interface ChallengeDetailViewProps {
  challenge: ChallengeItem;
  existingSubmission?: SubmissionItem;
  darkMode: boolean;
  submitting: boolean;
  submitError: string | null;
  onToggleTheme: () => void;
  onNavigateDashboard: () => void;
  onOpenExistingTracker: (submissionId: string) => void;
  onSubmitRepository: (payload: {
    challengeId: string;
    repoUrl: string;
    commitSha: string;
    consentConfirmed: boolean;
  }) => void;
}

const GITHUB_URL_REGEX = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/;
const COMMIT_SHA_REGEX = /^[a-fA-F0-9]{7,40}$/;

export function ChallengeDetailView({
  challenge,
  existingSubmission,
  darkMode,
  submitting,
  submitError,
  onToggleTheme,
  onNavigateDashboard,
  onOpenExistingTracker,
  onSubmitRepository,
}: ChallengeDetailViewProps) {
  const [repoUrl, setRepoUrl] = useState(existingSubmission?.repoUrl ?? '');
  const [commitSha, setCommitSha] = useState(existingSubmission?.commitShaInput ?? '');
  const [consentChecked, setConsentChecked] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setRepoUrl(existingSubmission?.repoUrl ?? '');
    setCommitSha(existingSubmission?.commitShaInput ?? '');
    setConsentChecked(false);
    setErrorMsg(null);
  }, [challenge.id, existingSubmission]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedUrl = repoUrl.trim();
    const trimmedSha = commitSha.trim();

    if (!GITHUB_URL_REGEX.test(trimmedUrl)) {
      setErrorMsg('Enter a valid public GitHub repository URL (https://github.com/owner/repo).');
      return;
    }

    if (trimmedSha.length > 0 && !COMMIT_SHA_REGEX.test(trimmedSha)) {
      setErrorMsg('Commit SHA must be a 7 to 40 character hexadecimal hash, or leave blank for HEAD.');
      return;
    }

    if (!consentChecked) {
      setErrorMsg('Please confirm ownership and consent to CodePrint analysis before submitting.');
      return;
    }

    setErrorMsg(null);
    onSubmitRepository({
      challengeId: challenge.id,
      repoUrl: trimmedUrl.replace(/\/$/, ''),
      commitSha: trimmedSha,
      consentConfirmed: consentChecked,
    });
  }

  function renderRequirementText(text: string) {
    const marker = 'README.md';
    if (!text.includes(marker)) {
      return <span>{text}</span>;
    }
    const [before, after] = text.split(marker);
    return (
      <span>
        {before}
        <code className="font-mono text-[12px] leading-[16px] px-1 py-0.5 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-low">
          {marker}
        </code>
        {after}
      </span>
    );
  }

  const combinedError = errorMsg || submitError;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        backLabel="Dashboard"
        onBack={onNavigateDashboard}
        title={challenge.title}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Requirements */}
        <section className="lg:col-span-7 flex flex-col gap-6 anim-enter">
          <div className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-4 py-1 rounded-full bg-accent text-on-accent font-body text-[12px] leading-[16px] font-semibold tracking-[0.2px]">
                {challenge.status} · Due {challenge.deadline}
              </span>
              <span className="px-4 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-body text-[12px] leading-[16px] font-semibold tracking-[0.2px]">
                {challenge.category} · {challenge.difficulty}
              </span>
            </div>

            <h1 className="font-headline text-[24px] leading-[32px] lg:text-[32px] lg:leading-[40px] tracking-[-0.2px] lg:tracking-[-0.25px] font-bold text-balance">
              {challenge.title}
            </h1>

            <p className="font-body text-[16px] leading-[24px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {challenge.description}
            </p>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {challenge.skills.map((tech) => (
                <span
                  key={tech}
                  className="px-4 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-mono text-[12px] leading-[16px]"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>

          <article className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-[20px] leading-[28px] font-semibold">
              Evaluation requirements
            </h2>
            <ul className="flex flex-col gap-2.5 text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {challenge.requirements.map((req) => (
                <li key={req} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="w-[18px] h-[18px] text-verified dark:text-dark-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  {renderRequirementText(req)}
                </li>
              ))}
            </ul>
          </article>

          {existingSubmission && (
            <div className="bg-verified-container/60 dark:bg-dark-primary-container/50 border border-verified/30 dark:border-dark-primary/30 rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <span className="font-body text-[14px] font-semibold text-on-verified-container dark:text-dark-on-primary-container">
                  Active submission · Status: {existingSubmission.status}
                </span>
                <span className="font-mono text-[12px] text-on-verified-container/80 dark:text-dark-on-primary-container/80">
                  SHA {existingSubmission.resolvedSha} · {existingSubmission.repoUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenExistingTracker(existingSubmission.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-verified text-on-verified dark:bg-dark-primary dark:text-dark-on-primary text-[13px] font-semibold hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Open submission tracker</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* Right: Submission Form */}
        <section className="lg:col-span-5 anim-enter">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 shadow-sm flex flex-col gap-6"
          >
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[24px] leading-[32px] tracking-[-0.15px] font-semibold">
                Submit repository
              </h2>
              <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Pinning a commit SHA ensures reviewers evaluate the exact snapshot you submitted.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="font-body text-[14px] leading-[20px] font-semibold tracking-[0.1px]">
                Public GitHub URL
              </span>
              <input
                type="url"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/username/repo"
                className="w-full px-4 py-2.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary font-mono text-[13px] leading-[20px]"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-body text-[14px] leading-[20px] font-semibold tracking-[0.1px]">
                Commit SHA (optional)
              </span>
              <input
                type="text"
                value={commitSha}
                onChange={(e) => setCommitSha(e.target.value)}
                placeholder="Leave blank to pin latest HEAD"
                className="w-full px-4 py-2.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary dark:focus:border-dark-primary dark:focus:ring-dark-primary font-mono text-[13px] leading-[20px]"
              />
              <span className="font-body text-[13px] leading-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                The exact resolved SHA is saved with your submission.
              </span>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer">
              <input
                id="consent-check"
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-light-outline text-light-primary focus:ring-light-primary dark:accent-dark-primary cursor-pointer shrink-0"
              />
              <span className="font-body text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                I confirm this is my own work, the repository is public, and I consent to static CodePrint analysis, quiz generation, and speaking transcription.
              </span>
            </label>

            {combinedError && (
              <div
                role="alert"
                className="px-4 py-3 rounded-md bg-flagged-container dark:bg-dark-error-container text-on-flagged-container dark:text-dark-on-error-container text-[13px] font-medium"
              >
                {combinedError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent hover:opacity-95 active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-50"
            >
              <Rocket className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="font-body text-[14px] leading-[20px] font-semibold tracking-[0.1px] whitespace-nowrap">
                {submitting ? 'Inspecting GitHub repository...' : 'Submit & analyse repository'}
              </span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
