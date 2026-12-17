import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChallengeItem,
  HireLensUser,
  InvitationItem,
  NotificationItem,
  SubmissionItem,
} from '../types';
import { AppHeader } from './AppHeader';

interface DeveloperDashboardViewProps {
  user: HireLensUser;
  challenges: ChallengeItem[];
  submissions: SubmissionItem[];
  invitations: InvitationItem[];
  notifications: NotificationItem[];
  passportIsPublic: boolean | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onSwitchAccountRole: () => void;
  onSelectChallenge: (challengeId: string) => void;
  onOpenTracker: (submissionId: string) => void;
  onOpenPassport: (passportId: string) => void;
  onMarkNotificationRead: (notifId: string) => void;
}

export function DeveloperDashboardView({
  user,
  challenges,
  submissions,
  invitations,
  notifications,
  passportIsPublic,
  darkMode,
  onToggleTheme,
  onSwitchAccountRole,
  onSelectChallenge,
  onOpenTracker,
  onOpenPassport,
  onMarkNotificationRead,
}: DeveloperDashboardViewProps) {
  const [showNotifications, setShowNotifications] = useState(false);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const verifiedSubs = useMemo(
    () => submissions.filter((s) => s.status === 'Verified' && typeof s.pri === 'number'),
    [submissions]
  );

  const overallPri = useMemo(() => {
    if (verifiedSubs.length === 0) return null;
    const sum = verifiedSubs.reduce((acc, s) => acc + (s.pri ?? 0), 0);
    return Math.round(sum / verifiedSubs.length);
  }, [verifiedSubs]);

  const submissionByChallenge = useMemo(() => {
    const map = new Map<string, SubmissionItem>();
    for (const s of submissions) {
      if (!map.has(s.challengeId)) {
        map.set(s.challengeId, s);
      }
    }
    return map;
  }, [submissions]);

  function statusBadgeStyle(status: SubmissionItem['status']) {
    if (status === 'Verified') {
      return 'bg-verified-container text-on-verified-container';
    }
    if (status === 'Flagged' || status === 'Analysis failed') {
      return 'bg-flagged-container text-on-flagged-container';
    }
    return 'bg-pending-container text-on-pending-container';
  }

  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    overallPri !== null
      ? ringCircumference * (1 - overallPri / 100)
      : ringCircumference;

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        brandTitle="HireLens"
        title="Developer Dashboard"
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        rightAction={
          <div className="flex items-center gap-2">
            {passportIsPublic !== null && (
              <button
                type="button"
                onClick={() => onOpenPassport(user.uid)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-verified-container text-on-verified-container text-[13px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>My Passport</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowNotifications((p) => !p)}
              aria-label="Toggle notifications"
              className="relative inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{unreadCount}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchAccountRole}
              className="px-3.5 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer whitespace-nowrap"
            >
              Account
            </button>
          </div>
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-8">
        {/* Notifications Drawer */}
        {showNotifications && (
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-3 anim-enter">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-[18px] font-semibold">Notifications</h2>
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="text-[13px] font-semibold text-light-primary dark:text-dark-primary cursor-pointer"
              >
                Close
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No notifications yet. Progress updates appear here as you submit and complete reviews.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`p-3.5 rounded-lg border flex flex-wrap items-center justify-between gap-3 ${
                      n.read
                        ? 'bg-light-surface-container-low/50 dark:bg-dark-surface-container-low border-transparent'
                        : 'bg-sage/15 dark:bg-dark-surface-container-high border-light-primary/40 dark:border-dark-primary/40'
                    }`}
                  >
                    <div>
                      <div className="text-[14px] font-semibold">{n.title}</div>
                      <div className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {n.body}
                      </div>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => onMarkNotificationRead(n.id)}
                        className="px-3 py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold cursor-pointer"
                      >
                        Mark read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Top PRI Ring & Profile Overview */}
        <section className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 anim-enter">
          <div className="flex items-center gap-6">
            <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
              <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity={0.14}
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="currentColor"
                  className="text-verified dark:text-dark-primary transition-all duration-500"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-[20px] font-semibold tabular-nums">
                  {overallPri !== null ? overallPri : 'Pending'}
                </span>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  PRI
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-verified dark:text-dark-primary">
                Developer · {user.email}
              </span>
              <h1 className="font-headline text-[24px] lg:text-[30px] leading-tight font-bold">
                {user.displayName}
              </h1>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {overallPri !== null
                  ? `${verifiedSubs.length} verified challenge${verifiedSubs.length > 1 ? 's' : ''} contributing to your Passport Readiness Index.`
                  : 'PRI stays Pending until Peer Review, Repository Quiz, CodePrint, and Speaking are all complete.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-lg px-4 py-3">
              <div className="font-mono text-[20px] tabular-nums">{challenges.length}</div>
              <div className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Challenges
              </div>
            </div>
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-lg px-4 py-3">
              <div className="font-mono text-[20px] tabular-nums">{submissions.length}</div>
              <div className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Submissions
              </div>
            </div>
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-lg px-4 py-3">
              <div className="font-mono text-[20px] tabular-nums">{invitations.length}</div>
              <div className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Invites
              </div>
            </div>
          </div>
        </section>

        {/* Open Challenges */}
        <section className="flex flex-col gap-4">
          <h2 className="font-headline text-[20px] font-semibold">Open Challenges</h2>
          {challenges.length === 0 ? (
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center flex flex-col items-center gap-2">
              <p className="font-headline text-[17px] font-semibold">No open challenges yet</p>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                Challenges created by recruiters will appear here for you to inspect and submit a GitHub repository.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {challenges.map((c) => {
                const sub = submissionByChallenge.get(c.id);
                return (
                  <article
                    key={c.id}
                    className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-semibold">
                        <span className="px-3 py-1 rounded-full bg-accent text-on-accent">
                          {c.status} · Due {c.deadline}
                        </span>
                        <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {c.roleTitle} · {c.difficulty}
                        </span>
                      </div>
                      <h3 className="font-headline text-[19px] font-semibold">{c.title}</h3>
                      <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {c.description}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {c.skills.map((skill) => (
                          <span
                            key={skill}
                            className="px-3 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-[12px]"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2">
                      {sub ? (
                        <button
                          type="button"
                          onClick={() => onOpenTracker(sub.id)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
                        >
                          <span>Open Tracker ({sub.status})</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectChallenge(c.id)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
                        >
                          <FolderGit2 className="w-4 h-4" aria-hidden="true" />
                          <span>View Challenge &amp; Submit</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* My Submissions */}
        <section className="flex flex-col gap-4">
          <h2 className="font-headline text-[20px] font-semibold">My Submissions</h2>
          {submissions.length === 0 ? (
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-8 text-center">
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                You have not submitted any repositories yet.
              </p>
            </div>
          ) : (
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <th className="py-3 px-4">Challenge</th>
                    <th className="py-3 px-4">Repository &amp; SHA</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">PRI</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-[14px]">
                  {submissions.map((sub) => (
                    <tr key={sub.id} className="hover:bg-light-surface-container-low/40 dark:hover:bg-dark-surface-container-low/40">
                      <td className="py-3.5 px-4 font-semibold">{sub.challengeTitle}</td>
                      <td className="py-3.5 px-4 font-mono text-[12px]">
                        {sub.repoUrl.replace('https://github.com/', '')} · {sub.resolvedSha.slice(0, 7)}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`px-3 py-1 rounded-full text-[12px] font-semibold whitespace-nowrap ${statusBadgeStyle(sub.status)}`}>
                          {sub.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {typeof sub.pri === 'number' ? sub.pri : 'Pending'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenTracker(sub.id)}
                          className="px-4 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer whitespace-nowrap"
                        >
                          Open Tracker
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Interview Invitations */}
        <section className="flex flex-col gap-4">
          <h2 className="font-headline text-[20px] font-semibold">Interview Invitations</h2>
          {invitations.length === 0 ? (
            <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-8 text-center">
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No interview invitations yet. Once your evaluation is Verified and published, recruiters can invite you here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {invitations.map((inv) => (
                <article
                  key={inv.id}
                  className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-5 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-verified dark:text-dark-primary">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Invited · {inv.challengeTitle}
                    </span>
                    <span className="font-mono text-[12px] tabular-nums inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      {inv.date} · {inv.time}
                    </span>
                  </div>
                  <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {inv.message}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      From {inv.recruiterName}
                    </span>
                    <a
                      href={inv.meetingLink.startsWith('https://') ? inv.meetingLink : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[12px] font-semibold"
                    >
                      <span>Join Meeting</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
