import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { QuizQuestionPublic, SpeakingPromptQuestion, SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';

interface QuizViewProps {
  submission: SubmissionItem;
  darkMode: boolean;
  onToggleTheme: () => void;
  onBackToTracker: () => void;
  onQuizCompleted: (updated: SubmissionItem) => void;
}

export function QuizView({
  submission,
  darkMode,
  onToggleTheme,
  onBackToTracker,
  onQuizCompleted,
}: QuizViewProps) {
  const [questions, setQuestions] = useState<QuizQuestionPublic[]>(
    submission.quizQuestions ?? []
  );
  const [loading, setLoading] = useState(
    !submission.quizQuestions || submission.quizQuestions.length === 0
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(submission.tabSwitchCount);

  async function loadOrGenerateQuiz() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        quizQuestions: QuizQuestionPublic[];
        speakingPrompts: SpeakingPromptQuestion[];
      }>(`/api/submissions/${submission.id}/quiz/generate`, {
        method: 'POST',
      });
      setQuestions(res.quizQuestions);
      onQuizCompleted({
        ...submission,
        quizQuestions: res.quizQuestions,
        speakingPrompts: res.speakingPrompts,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate quiz.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!submission.quizQuestions || submission.quizQuestions.length === 0) {
      void loadOrGenerateQuiz();
    }
  }, [submission.id]);

  // Quiz timer
  useEffect(() => {
    if (loading || errorMsg || questions.length === 0 || submission.quizSubmitted) return;
    const t = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [loading, errorMsg, questions.length, submission.quizSubmitted]);

  // Log tab switching during quiz (flags for human check, never sets score to zero)
  useEffect(() => {
    if (loading || errorMsg || questions.length === 0 || submission.quizSubmitted) return;
    function onVisibilityChange() {
      if (document.hidden) {
        apiRequest<{ tabSwitchCount: number }>(
          `/api/submissions/${submission.id}/quiz/tab-switch`,
          { method: 'POST' }
        )
          .then((res) => setTabSwitches(res.tabSwitchCount))
          .catch(() => {});
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [loading, errorMsg, questions.length, submission.id, submission.quizSubmitted]);

  async function handleSubmitQuiz() {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ submission: SubmissionItem }>(
        `/api/submissions/${submission.id}/quiz/submit`,
        {
          method: 'POST',
          body: { answers },
        }
      );
      onQuizCompleted(res.submission);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to grade quiz.');
    } finally {
      setSubmitting(false);
    }
  }

  const currentQuestion = questions[currentIndex];
  const answeredCount = Object.keys(answers).length;
  const formattedTime = `${Math.floor(elapsedSec / 60)}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        backLabel="Tracker"
        onBack={onBackToTracker}
        title={`${submission.challengeTitle} · Repository Quiz`}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        rightAction={
          <div className="flex items-center gap-3 font-mono text-[13px] tabular-nums">
            {tabSwitches > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-pending-container text-on-pending-container font-body text-[12px] font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Tab switches logged: {tabSwitches}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {formattedTime}
            </span>
          </div>
        }
      />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-6">
        {loading && (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 flex flex-col items-center gap-3 text-center">
            <RefreshCw className="w-6 h-6 animate-spin text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <p className="font-headline text-[18px] font-semibold">
              Generating verified repository questions...
            </p>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
              Every question is checked verbatim against your fetched repository files before appearing.
            </p>
          </div>
        )}

        {!loading && errorMsg && (
          <div
            role="alert"
            className="bg-flagged-container dark:bg-dark-error-container border border-flagged/30 rounded-xl p-8 flex flex-col items-center gap-4 text-center"
          >
            <p className="font-headline text-[18px] font-semibold text-on-flagged-container dark:text-dark-on-error-container">
              Quiz generation error
            </p>
            <p className="text-[14px] text-on-flagged-container dark:text-dark-on-error-container">
              {errorMsg}
            </p>
            <button
              type="button"
              onClick={loadOrGenerateQuiz}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-flagged text-on-flagged text-[13px] font-semibold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {!loading && !errorMsg && questions.length === 0 && (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-8 text-center">
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No verified quiz questions are available for this repository.
            </p>
          </div>
        )}

        {!loading && !errorMsg && currentQuestion && !submission.quizSubmitted && (
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-6 anim-enter">
            {/* Progress bar */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[13px] font-semibold">
                <span className="font-mono tabular-nums">
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span className="font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {answeredCount}/{questions.length} answered
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
                <div
                  className="h-full bg-verified dark:bg-dark-primary transition-all duration-200"
                  style={{
                    width: `${Math.round(((currentIndex + 1) / questions.length) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {/* Evidence Code Snippet & File Path */}
            <div className="flex flex-col gap-2">
              <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
                Evidence file: {currentQuestion.evidencePath}
              </span>
              <pre className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px] leading-[19px] overflow-x-auto whitespace-pre-wrap">
                <code>{currentQuestion.evidenceQuote}</code>
              </pre>
            </div>

            <h1 className="font-headline text-[20px] leading-[28px] font-semibold">
              {currentQuestion.question}
            </h1>

            <div className="flex flex-col gap-2.5">
              {currentQuestion.options.map((opt, idx) => {
                const selected = answers[currentQuestion.id] === idx;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({
                        ...prev,
                        [currentQuestion.id]: idx,
                      }))
                    }
                    className={`text-left px-4 py-3.5 rounded-lg border text-[14px] leading-[20px] transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sage/25 dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary font-semibold'
                        : 'bg-light-surface-container-low/50 dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-outline'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="px-5 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
                >
                  Next Question
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting || answeredCount < questions.length}
                  onClick={handleSubmitQuiz}
                  className="px-6 py-2.5 rounded-full bg-verified text-on-verified text-[13px] font-semibold disabled:opacity-45 cursor-pointer"
                >
                  {submitting
                    ? 'Grading on server...'
                    : `Submit Quiz (${answeredCount}/${questions.length})`}
                </button>
              )}
            </div>
          </section>
        )}

        {submission.quizSubmitted && (
          <section className="bg-verified-container/50 dark:bg-dark-primary-container/50 border border-verified/30 rounded-xl p-8 flex flex-col items-center gap-4 text-center">
            <CheckCircle2 className="w-8 h-8 text-verified dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-headline text-[22px] font-semibold">
              Repository Quiz Graded: {submission.quizScore}%
            </h2>
            <p className="font-mono text-[13px] tabular-nums">
              {submission.quizCorrectCount} of {submission.quizTotalCount} correct
            </p>
            <button
              type="button"
              onClick={onBackToTracker}
              className="px-6 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
            >
              Return to Submission Tracker
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
