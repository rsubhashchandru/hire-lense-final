import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PassportPublicView } from '../types';
import { AppHeader } from './AppHeader';
import { RadarChart } from './RadarChart';

interface PassportViewProps {
  passportId: string;
  darkMode: boolean;
  onToggleTheme: () => void;
  onBack: () => void;
  onPrivacyChanged: (isPublic: boolean | null) => void;
}

export function PassportView({
  passportId,
  darkMode,
  onToggleTheme,
  onBack,
  onPrivacyChanged,
}: PassportViewProps) {
  const [passport, setPassport] = useState<PassportPublicView | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPrivateError, setIsPrivateError] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadPassport() {
    setLoading(true);
    setIsPrivateError(false);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ passport: PassportPublicView; isOwner: boolean }>(
        `/api/passports/${encodeURIComponent(passportId)}`,
        { requireAuth: false }
      );
      setPassport(res.passport);
      setIsOwner(res.isOwner);
      const url = `${window.location.origin}/passport/${encodeURIComponent(passportId)}`;
      const qr = await QRCode.toDataURL(url, { width: 140, margin: 1 });
      setQrDataUrl(qr);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load passport.';
      if (msg.toLowerCase().includes('private')) {
        setIsPrivateError(true);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPassport();
  }, [passportId]);

  async function handlePrivacy(action: 'publish' | 'hide' | 'remove') {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ passport: { isPublic: boolean } | null }>(
        '/api/passports/privacy',
        { method: 'POST', body: { action } }
      );
      onPrivacyChanged(res.passport ? res.passport.isPublic : null);
      if (action === 'remove') {
        onBack();
      } else {
        await loadPassport();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update passport visibility.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        backLabel="Back"
        onBack={onBack}
        title="HireLens Verified Passport"
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-6">
        {loading && (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center">
            Loading HireLens Passport...
          </div>
        )}

        {!loading && isPrivateError && (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-3">
            <Lock className="w-8 h-8 text-pending" aria-hidden="true" />
            <h1 className="font-headline text-[22px] font-semibold">
              This HireLens Passport is Private
            </h1>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
              Passports are private by default until published by their owner.
            </p>
          </div>
        )}

        {!loading && errorMsg && (
          <div role="alert" className="bg-flagged-container text-on-flagged-container rounded-xl p-6">
            {errorMsg}
          </div>
        )}

        {!loading && passport && (
          <div className="flex flex-col gap-6 anim-enter">
            {isOwner && (
              <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="text-[13px] font-semibold">
                  Owner Controls · Visibility:{' '}
                  <span className={passport.isPublic ? 'text-verified dark:text-dark-primary' : 'text-pending'}>
                    {passport.isPublic ? 'Public' : 'Private'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!passport.isPublic ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePrivacy('publish')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-verified text-on-verified text-[13px] font-semibold cursor-pointer"
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                      Publish Passport
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePrivacy('hide')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-pending text-on-pending text-[13px] font-semibold cursor-pointer"
                    >
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                      Hide Passport
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePrivacy('remove')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-flagged-container text-on-flagged-container text-[13px] font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Remove
                  </button>
                </div>
              </section>
            )}

            <section className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex flex-col gap-2">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-verified text-on-verified text-[12px] font-semibold self-start">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Verified HireLens Passport</span>
                </div>
                <h1 className="font-headline text-[28px] lg:text-[34px] font-bold">
                  {passport.candidateName}
                </h1>
                <p className="font-mono text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  PRI {passport.pri ?? 'Pending'}/100 · {passport.verifiedCount} Verified Challenge{passport.verifiedCount === 1 ? '' : 's'}
                </p>
              </div>

              {qrDataUrl && (
                <div className="bg-white p-3 rounded-xl border border-light-outline-variant flex flex-col items-center gap-1 self-start">
                  <img
                    src={qrDataUrl}
                    alt="QR code linking to this HireLens Passport"
                    className="w-28 h-28"
                  />
                  <span className="font-mono text-[10px] text-slate-700">
                    /passport/{passport.id.slice(0, 8)}
                  </span>
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-6 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
                <h2 className="font-headline text-[18px] font-semibold">Four Pillar Scores</h2>
                {(
                  [
                    { label: 'Peer Review (40%)', val: passport.scores.peerReview },
                    { label: 'Repository Quiz (25%)', val: passport.scores.quiz },
                    { label: 'GitHub CodePrint (20%)', val: passport.scores.codePrint },
                    { label: 'Speaking (15%)', val: passport.scores.speaking },
                  ] as const
                ).map((item) => (
                  <div key={item.label} className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[13px] font-semibold">
                      <span>{item.label}</span>
                      <span className="font-mono tabular-nums">
                        {item.val !== null ? `${item.val}/100` : 'Pending'}
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
                      <div
                        className="h-full bg-verified dark:bg-dark-primary"
                        style={{ width: `${item.val ?? 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </section>

              <section className="lg:col-span-6 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col items-center gap-3">
                <h2 className="w-full font-headline text-[18px] font-semibold">CodePrint Profile</h2>
                {passport.latestCodePrint ? (
                  <RadarChart
                    primary={{
                      label: passport.candidateName,
                      axes: passport.latestCodePrint.axes,
                      strokeColor: '#0F766E',
                      fillColor: 'rgba(15, 118, 110, 0.22)',
                    }}
                    size={240}
                  />
                ) : (
                  <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    CodePrint radar appears once a verified challenge exists.
                  </p>
                )}
              </section>
            </div>

            <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-3">
              <h2 className="font-headline text-[18px] font-semibold">Verified Challenges</h2>
              {passport.verifiedChallenges.length === 0 ? (
                <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No verified challenges recorded on this passport yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {passport.verifiedChallenges.map((vc) => (
                    <li
                      key={vc.submissionId}
                      className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[15px]">
                          <CheckCircle2 className="w-4 h-4 text-verified dark:text-dark-primary" aria-hidden="true" />
                          <span>{vc.challengeTitle}</span>
                        </div>
                        <div className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {vc.roleTitle} · {vc.repoUrl.replace('https://github.com/', '')} · {vc.resolvedSha.slice(0, 7)}
                        </div>
                      </div>
                      <span className="px-3.5 py-1 rounded-full bg-verified-container text-on-verified-container font-mono text-[13px] font-semibold tabular-nums">
                        PRI {vc.pri}/100
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
