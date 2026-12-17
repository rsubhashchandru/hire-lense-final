import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Mic, RefreshCw, RotateCcw, Square, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';

interface SpeakingRoundViewProps {
  submission: SubmissionItem;
  darkMode: boolean;
  onToggleTheme: () => void;
  onBackToTracker: () => void;
  onSubmissionUpdated: (updated: SubmissionItem) => void;
}

export function SpeakingRoundView({
  submission,
  darkMode,
  onToggleTheme,
  onBackToTracker,
  onSubmissionUpdated,
}: SpeakingRoundViewProps) {
  const prompts = submission.speakingPrompts ?? [];
  const [activePromptIdx, setActivePromptIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(90);
  const [recording, setRecording] = useState(false);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState('audio/webm');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    let active = true;
    async function initDevices() {
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: true,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!active) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = audioOnly;
        } catch {
          setMediaError('Microphone access is needed to record your speaking explanation.');
        }
      }
    }
    void initDevices();

    return () => {
      active = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          stopRecording();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  function startRecording() {
    setApiError(null);
    setRecordedBlob(null);
    if (!streamRef.current) {
      setMediaError('Microphone stream is not active. Allow mic permission and retry.');
      return;
    }

    const audioTracks = streamRef.current.getAudioTracks();
    const audioStream = new MediaStream(audioTracks);
    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const chosenMime =
      mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'audio/webm';

    chunksRef.current = [];
    const rec = new MediaRecorder(audioStream, { mimeType: chosenMime });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const baseMime = chosenMime.split(';')[0];
      const blob = new Blob(chunksRef.current, { type: baseMime });
      setRecordedMime(baseMime);
      setRecordedBlob(blob);
      setRecording(false);
    };

    rec.start(500);
    recorderRef.current = rec;
    setSecondsLeft(90);
    setRecording(true);
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  async function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not encode audio recording.'));
      reader.readAsDataURL(blob);
    });
  }

  async function submitRecordedPrompt() {
    if (!recordedBlob || !activePrompt) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const base64Audio = await blobToBase64(recordedBlob);
      const res = await apiRequest<{ submission: SubmissionItem }>(
        `/api/submissions/${submission.id}/speaking/score`,
        {
          method: 'POST',
          body: {
            promptId: activePrompt.id,
            base64Audio,
            mimeType: recordedMime,
          },
        }
      );
      onSubmissionUpdated(res.submission);
      setRecordedBlob(null);
      if (activePromptIdx < prompts.length - 1) {
        setActivePromptIdx(activePromptIdx + 1);
        setSecondsLeft(90);
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Speaking scoring failed. Please retry.');
    } finally {
      setSubmitting(false);
    }
  }

  const activePrompt = prompts[activePromptIdx];
  const scoredItem = activePrompt
    ? submission.speakingItems.find((s) => s.promptId === activePrompt.id)
    : undefined;

  const formattedTime = `${Math.floor(secondsLeft / 60)}:${String(
    secondsLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        backLabel="Tracker"
        onBack={onBackToTracker}
        title={`${submission.challengeTitle} · Speaking Round`}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-6">
        {prompts.length === 0 ? (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-8 text-center">
            <p className="text-[14px]">Complete quiz generation first to load your speaking prompts.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Camera Preview + Prompt Switcher */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-hidden">
                <div className="aspect-video bg-dark-surface-container-lowest flex items-center justify-center relative">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                  {!streamRef.current?.getVideoTracks().length && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-dark-on-surface-variant text-[13px] px-4 text-center">
                      <Camera className="w-6 h-6" aria-hidden="true" />
                      <span>Camera preview optional; audio is transcribed for scoring only.</span>
                    </div>
                  )}
                </div>
                <div className="p-4 text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Recordings are transcribed and discarded immediately after scoring. Accent, voice, and appearance are never scored.
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {prompts.map((p, idx) => {
                  const done = submission.speakingItems.some((s) => s.promptId === p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (recording) return;
                        setActivePromptIdx(idx);
                        setSecondsLeft(90);
                        setRecordedBlob(null);
                        setApiError(null);
                      }}
                      className={`p-4 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                        idx === activePromptIdx
                          ? 'bg-sage/25 dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary'
                          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
                      }`}
                    >
                      <span className="font-headline text-[14px] font-semibold">
                        Prompt {idx + 1} · {p.title}
                      </span>
                      {done && (
                        <CheckCircle2 className="w-4 h-4 text-verified dark:text-dark-primary shrink-0" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Question, 90s Timer, Record & Re-try */}
            <div className="lg:col-span-7 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-[12px] text-light-primary dark:text-dark-primary">
                    Prompt {activePromptIdx + 1} of {prompts.length} · 90s limit
                  </span>
                  <h1 className="font-headline text-[20px] leading-[28px] font-semibold mt-1">
                    {activePrompt.question}
                  </h1>
                </div>
                <div className="px-4 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center shrink-0">
                  <div className="font-mono text-[24px] font-semibold tabular-nums">
                    {formattedTime}
                  </div>
                  <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Timer
                  </div>
                </div>
              </div>

              {mediaError && (
                <div role="alert" className="px-4 py-3 rounded-lg bg-flagged-container text-on-flagged-container text-[13px]">
                  {mediaError}
                </div>
              )}

              {apiError && (
                <div role="alert" className="px-4 py-3 rounded-lg bg-flagged-container text-on-flagged-container text-[13px] flex items-center justify-between gap-3">
                  <span>{apiError}</span>
                  <button
                    type="button"
                    onClick={submitRecordedPrompt}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-flagged text-on-flagged text-[12px] font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Retry
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {!recording ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>{recordedBlob ? 'Re-try Recording' : 'Start Recording'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-flagged text-on-flagged text-[13px] font-semibold cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Stop Recording</span>
                  </button>
                )}

                {recordedBlob && !recording && (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setRecordedBlob(null);
                        setSecondsLeft(90);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>Clear</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={submitRecordedPrompt}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-verified text-on-verified text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>{submitting ? 'Transcribing & Scoring...' : 'Submit Recording'}</span>
                    </button>
                  </>
                )}
              </div>

              {scoredItem && (
                <div className="p-5 rounded-xl bg-verified-container/40 dark:bg-dark-primary-container/40 border border-verified/30 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-on-verified-container dark:text-dark-on-primary-container">
                      Scored · Average {scoredItem.averageScore}/100
                    </span>
                    <span className="font-mono text-[12px] tabular-nums">
                      K {scoredItem.knowledge} · R {scoredItem.relevance} · C {scoredItem.clarity} · S {scoredItem.structure}
                    </span>
                  </div>
                  <p className="text-[13px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {scoredItem.transcript}
                  </p>
                </div>
              )}

              {submission.speakingItems.length >= prompts.length && (
                <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-4">
                  <span className="text-[13px] font-semibold text-verified dark:text-dark-primary">
                    Both speaking prompts scored ({submission.speakingScore}/100).
                  </span>
                  <button
                    type="button"
                    onClick={onBackToTracker}
                    className="px-5 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
                  >
                    Back to Tracker
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
