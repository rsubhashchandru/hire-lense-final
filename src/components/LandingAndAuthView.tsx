import { useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { apiRequest } from '../lib/api';
import type { HireLensUser, UserRole } from '../types';
import { AppHeader } from './AppHeader';

interface LandingAndAuthViewProps {
  currentUser: HireLensUser | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (user: HireLensUser) => void;
  onEnterWorkspace: () => void;
  onOpenPassportLookup: (passportId: string) => void;
}

const FLOW_STEPS = [
  { step: '01', name: 'Challenge', desc: 'Recruiter publishes role, required skills, and deadline.' },
  { step: '02', name: 'Submit', desc: 'Developer consents and pins a public GitHub URL and commit SHA.' },
  { step: '03', name: 'Analyse', desc: 'CodePrint inspects commits, languages, and up to 14 key files.' },
  { step: '04', name: 'Quiz', desc: '10 code-grounded MCQs verified verbatim against repo files.' },
  { step: '05', name: 'Speak', desc: 'Two 90-second explanations transcribed and scored fairly.' },
  { step: '06', name: 'Review', desc: 'Two independent reviewers score five rubric criteria.' },
  { step: '07', name: 'Passport', desc: 'Verified PRI passport published with QR code and privacy controls.' },
];

export function LandingAndAuthView({
  currentUser,
  darkMode,
  onToggleTheme,
  onAuthenticated,
  onEnterWorkspace,
  onOpenPassportLookup,
}: LandingAndAuthViewProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>(
    currentUser?.role ?? 'developer'
  );
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [passportIdInput, setPassportIdInput] = useState('');

  async function handleGoogleAuthAndRole() {
    setErrorMsg(null);
    if ((selectedRole === 'reviewer' || selectedRole === 'recruiter') && !inviteCode.trim()) {
      setErrorMsg(`An invite code is required to sign in as ${selectedRole}.`);
      return;
    }

    setLoading(true);
    try {
      if (!auth.currentUser) {
        await signInWithPopup(auth, googleProvider);
      }
      const res = await apiRequest<{ user: HireLensUser }>('/api/auth/session', {
        method: 'POST',
        body: {
          requestedRole: selectedRole,
          inviteCode: inviteCode.trim(),
        },
      });
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    window.location.reload();
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        brandTitle="HireLens"
        title="Evidence-Based Developer Evaluation"
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        rightAction={
          currentUser ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="px-4 py-1.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Open {currentUser.role} workspace
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3.5 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer whitespace-nowrap"
              >
                Sign out
              </button>
            </div>
          ) : undefined
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Product Hero + 7-Stage Flow */}
        <section className="lg:col-span-7 flex flex-col gap-6 anim-enter">
          <div className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-4 py-1 rounded-full bg-accent text-on-accent font-body text-[12px] font-semibold">
                Hiring with evidence, not just claims
              </span>
              <span className="px-4 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-body text-[12px] font-semibold">
                Static Inspection · Human Review · Verified Passport
              </span>
            </div>

            <h1 className="font-headline text-[28px] leading-[36px] lg:text-[40px] lg:leading-[48px] tracking-[-0.4px] font-bold text-balance">
              Verify real engineering work before the interview.
            </h1>

            <p className="font-body text-[16px] leading-[24px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              HireLens pairs static GitHub CodePrint metrics, code-grounded quizzes, spoken architecture defenses, and calibrated dual human reviews into one transparent Passport Readiness Index.
            </p>

            <div className="p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Unified PRI Formula
              </span>
              <span className="font-mono text-[13px] text-light-on-surface dark:text-dark-on-surface">
                PRI = 40% Peer Review + 25% Repository Quiz + 20% CodePrint + 15% Speaking
              </span>
            </div>
          </div>

          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-4">
            <h2 className="font-headline text-[20px] font-semibold">
              Seven-Stage Evaluation Flow
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="p-4 rounded-lg bg-light-surface-container-low/70 dark:bg-dark-surface-container-low border border-light-outline-variant/70 dark:border-dark-outline-variant flex flex-col gap-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] text-verified dark:text-dark-primary font-medium">
                      {item.step}
                    </span>
                    <span className="font-headline text-[15px] font-semibold">
                      {item.name}
                    </span>
                  </div>
                  <p className="text-[13px] leading-[19px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (passportIdInput.trim()) {
                onOpenPassportLookup(passportIdInput.trim());
              }
            }}
            className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-3"
          >
            <div className="flex items-center gap-2 shrink-0">
              <ShieldCheck className="w-5 h-5 text-verified dark:text-dark-primary" aria-hidden="true" />
              <span className="text-[14px] font-semibold">View Public Passport</span>
            </div>
            <input
              type="text"
              value={passportIdInput}
              onChange={(e) => setPassportIdInput(e.target.value)}
              placeholder="Enter Passport ID"
              className="flex-1 px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[13px]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer whitespace-nowrap"
            >
              Open Passport
            </button>
          </form>
        </section>

        {/* Right: Google Sign-In + Role Selection */}
        <section className="lg:col-span-5 anim-enter">
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 shadow-sm flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-[24px] leading-[32px] font-semibold">
                {currentUser ? 'Switch Role or Enter Workspace' : 'Sign in with Google'}
              </h2>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Developer access is open by default. Reviewer and Recruiter roles require a server-verified invite code.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold">Choose your role</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'developer', label: 'Developer' },
                    { id: 'reviewer', label: 'Reviewer' },
                    { id: 'recruiter', label: 'Recruiter' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSelectedRole(r.id);
                      setErrorMsg(null);
                    }}
                    className={`px-3 py-2.5 rounded-lg border text-[13px] font-semibold transition-colors cursor-pointer ${
                      selectedRole === r.id
                        ? 'bg-light-tertiary text-light-on-tertiary dark:bg-accent dark:text-on-accent border-transparent'
                        : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {(selectedRole === 'reviewer' || selectedRole === 'recruiter') && (
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold inline-flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-pending" aria-hidden="true" />
                  {selectedRole === 'reviewer' ? 'Reviewer Invite Code' : 'Recruiter Invite Code'}
                </span>
                <input
                  type="password"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Enter invite code verified by server"
                  className="w-full px-4 py-2.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[13px] focus:outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary"
                />
                <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Verified against server Secrets ({selectedRole === 'reviewer' ? 'REVIEWER_INVITE_CODE' : 'RECRUITER_INVITE_CODE'}).
                </span>
              </label>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="px-4 py-3 rounded-md bg-flagged-container dark:bg-dark-error-container text-on-flagged-container dark:text-dark-on-error-container text-[13px] font-medium"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleAuthAndRole}
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-4 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent hover:opacity-95 active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-50"
            >
              <span className="text-[14px] font-semibold">
                {loading
                  ? 'Verifying session...'
                  : currentUser
                  ? `Continue as ${selectedRole}`
                  : `Sign in with Google as ${selectedRole}`}
              </span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <ul className="flex flex-col gap-2 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-verified dark:text-dark-primary shrink-0 mt-0.5" aria-hidden="true" />
                <span>Scores and quiz answer keys are computed and stored strictly on the server.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-verified dark:text-dark-primary shrink-0 mt-0.5" aria-hidden="true" />
                <span>Missing assessment pillars display as Pending, never as zero.</span>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
