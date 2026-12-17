import React, { Component, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ChallengeDetailView } from './components/ChallengeDetailView';
import { DeveloperDashboardView } from './components/DeveloperDashboardView';
import { LandingAndAuthView } from './components/LandingAndAuthView';
import { PassportView } from './components/PassportView';
import { QuizView } from './components/QuizView';
import { RecruiterWorkspaceView } from './components/RecruiterWorkspaceView';
import { ReviewerQueueView } from './components/ReviewerQueueView';
import { SpeakingRoundView } from './components/SpeakingRoundView';
import { SubmissionTrackerView } from './components/SubmissionTrackerView';
import { auth } from './firebase';
import { apiRequest } from './lib/api';
import type {
  ChallengeItem,
  HireLensUser,
  InvitationItem,
  NotificationItem,
  SubmissionItem,
} from './types';

type AppRoute =
  | { view: 'landing' }
  | { view: 'dashboard' }
  | { view: 'challenge'; challengeId: string }
  | { view: 'tracker'; submissionId: string }
  | { view: 'quiz'; submissionId: string }
  | { view: 'speaking'; submissionId: string }
  | { view: 'reviewer' }
  | { view: 'recruiter' }
  | { view: 'passport'; passportId: string };

const THEME_STORAGE_KEY = 'hirelens-theme-v1';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-3">
            <h1 className="font-headline text-[20px] font-semibold">Something went wrong</h1>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="self-start px-5 py-2 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer"
            >
              Reload HireLens
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getInitialRouteFromLocation(): AppRoute {
  const match = /^\/passport\/([^/]+)\/?$/.exec(window.location.pathname);
  if (match) {
    return { view: 'passport', passportId: decodeURIComponent(match[1]) };
  }
  return { view: 'landing' };
}

function HireLensApp() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<HireLensUser | null>(null);
  const [route, setRoute] = useState<AppRoute>(getInitialRouteFromLocation);

  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [passportIsPublic, setPassportIsPublic] = useState<boolean | null>(null);

  const [submittingRepo, setSubmittingRepo] = useState(false);
  const [submitRepoError, setSubmitRepoError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const res = await apiRequest<{ user: HireLensUser | null }>('/api/auth/me');
        if (res.user) {
          setCurrentUser(res.user);
        } else {
          // Initialize default developer profile on first Google sign-in
          const created = await apiRequest<{ user: HireLensUser }>('/api/auth/session', {
            method: 'POST',
            body: { requestedRole: 'developer' },
          });
          setCurrentUser(created.user);
        }
      } catch {
        setCurrentUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  async function refreshWorkspaceData(user: HireLensUser) {
    try {
      const [chalRes, notifRes] = await Promise.all([
        apiRequest<{ challenges: ChallengeItem[] }>('/api/challenges'),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
      ]);
      setChallenges(chalRes.challenges);
      setNotifications(notifRes.notifications);

      if (user.role === 'developer') {
        const mineRes = await apiRequest<{
          submissions: SubmissionItem[];
          invitations: InvitationItem[];
          passport: { isPublic: boolean } | null;
        }>('/api/submissions/mine');
        setSubmissions(mineRes.submissions);
        setInvitations(mineRes.invitations);
        setPassportIsPublic(mineRes.passport ? mineRes.passport.isPublic : null);
      }
    } catch {
      // Handled per view
    }
  }

  useEffect(() => {
    if (currentUser) {
      void refreshWorkspaceData(currentUser);
    }
  }, [currentUser?.uid, currentUser?.role]);

  function routeToRoleHome(role: HireLensUser['role']) {
    if (role === 'reviewer') setRoute({ view: 'reviewer' });
    else if (role === 'recruiter') setRoute({ view: 'recruiter' });
    else setRoute({ view: 'dashboard' });
    window.history.pushState({}, '', '/');
  }

  function openPassportRoute(passportId: string) {
    window.history.pushState({}, '', `/passport/${encodeURIComponent(passportId)}`);
    setRoute({ view: 'passport', passportId });
  }

  function toggleTheme() {
    setDarkMode((p) => !p);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-[14px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Initializing HireLens session...
        </div>
      </div>
    );
  }

  if (route.view === 'passport') {
    return (
      <PassportView
        passportId={route.passportId}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        onBack={() => {
          window.history.pushState({}, '', '/');
          if (currentUser) {
            routeToRoleHome(currentUser.role);
          } else {
            setRoute({ view: 'landing' });
          }
        }}
        onPrivacyChanged={(nextPublic) => setPassportIsPublic(nextPublic)}
      />
    );
  }

  if (!currentUser || route.view === 'landing') {
    return (
      <LandingAndAuthView
        currentUser={currentUser}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          routeToRoleHome(user.role);
        }}
        onEnterWorkspace={() => {
          if (currentUser) routeToRoleHome(currentUser.role);
        }}
        onOpenPassportLookup={(pid) => openPassportRoute(pid)}
      />
    );
  }

  if (route.view === 'reviewer' && currentUser.role === 'reviewer') {
    return (
      <ReviewerQueueView
        user={currentUser}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        onSwitchAccountRole={() => setRoute({ view: 'landing' })}
      />
    );
  }

  if (route.view === 'recruiter' && currentUser.role === 'recruiter') {
    return (
      <RecruiterWorkspaceView
        user={currentUser}
        challenges={challenges}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        onSwitchAccountRole={() => setRoute({ view: 'landing' })}
        onChallengeCreated={(c) => setChallenges((prev) => [c, ...prev])}
        onOpenPassport={(pid) => openPassportRoute(pid)}
      />
    );
  }

  if (route.view === 'challenge') {
    const challenge = challenges.find((c) => c.id === route.challengeId);
    if (challenge) {
      const existingSub = submissions.find((s) => s.challengeId === challenge.id);
      return (
        <ChallengeDetailView
          challenge={challenge}
          existingSubmission={existingSub}
          darkMode={darkMode}
          submitting={submittingRepo}
          submitError={submitRepoError}
          onToggleTheme={toggleTheme}
          onNavigateDashboard={() => setRoute({ view: 'dashboard' })}
          onOpenExistingTracker={(subId) => setRoute({ view: 'tracker', submissionId: subId })}
          onSubmitRepository={async (payload) => {
            setSubmittingRepo(true);
            setSubmitRepoError(null);
            try {
              const res = await apiRequest<{
                submission: SubmissionItem;
                analysisError?: string;
              }>('/api/submissions', {
                method: 'POST',
                body: payload,
              });
              setSubmissions((prev) => [
                res.submission,
                ...prev.filter((s) => s.id !== res.submission.id),
              ]);
              setRoute({ view: 'tracker', submissionId: res.submission.id });
            } catch (err) {
              setSubmitRepoError(
                err instanceof Error ? err.message : 'Failed to submit repository.'
              );
            } finally {
              setSubmittingRepo(false);
            }
          }}
        />
      );
    }
  }

  if (route.view === 'tracker') {
    const sub = submissions.find((s) => s.id === route.submissionId);
    if (sub) {
      return (
        <SubmissionTrackerView
          submission={sub}
          passportIsPublic={passportIsPublic}
          darkMode={darkMode}
          onToggleTheme={toggleTheme}
          onBackToDashboard={() => setRoute({ view: 'dashboard' })}
          onUpdateSubmission={(updated) => {
            setSubmissions((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item))
            );
          }}
          onUpdatePassportPrivacy={async (action) => {
            const res = await apiRequest<{ passport: { isPublic: boolean } | null }>(
              '/api/passports/privacy',
              { method: 'POST', body: { action } }
            );
            setPassportIsPublic(res.passport ? res.passport.isPublic : null);
          }}
          onStartQuiz={() => setRoute({ view: 'quiz', submissionId: sub.id })}
          onStartSpeaking={() => setRoute({ view: 'speaking', submissionId: sub.id })}
          onOpenPassport={(pid) => openPassportRoute(pid)}
        />
      );
    }
  }

  if (route.view === 'quiz') {
    const sub = submissions.find((s) => s.id === route.submissionId);
    if (sub) {
      return (
        <QuizView
          submission={sub}
          darkMode={darkMode}
          onToggleTheme={toggleTheme}
          onBackToTracker={() => setRoute({ view: 'tracker', submissionId: sub.id })}
          onQuizCompleted={(updated) => {
            setSubmissions((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item))
            );
          }}
        />
      );
    }
  }

  if (route.view === 'speaking') {
    const sub = submissions.find((s) => s.id === route.submissionId);
    if (sub) {
      return (
        <SpeakingRoundView
          submission={sub}
          darkMode={darkMode}
          onToggleTheme={toggleTheme}
          onBackToTracker={() => setRoute({ view: 'tracker', submissionId: sub.id })}
          onSubmissionUpdated={(updated) => {
            setSubmissions((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item))
            );
          }}
        />
      );
    }
  }

  return (
    <DeveloperDashboardView
      user={currentUser}
      challenges={challenges}
      submissions={submissions}
      invitations={invitations}
      notifications={notifications}
      passportIsPublic={passportIsPublic}
      darkMode={darkMode}
      onToggleTheme={toggleTheme}
      onSwitchAccountRole={() => setRoute({ view: 'landing' })}
      onSelectChallenge={(challengeId) => {
        setSubmitRepoError(null);
        setRoute({ view: 'challenge', challengeId });
      }}
      onOpenTracker={(submissionId) => setRoute({ view: 'tracker', submissionId })}
      onOpenPassport={(pid) => openPassportRoute(pid)}
      onMarkNotificationRead={async (notifId) => {
        try {
          await apiRequest(`/api/notifications/${notifId}/read`, { method: 'POST' });
          setNotifications((prev) =>
            prev.map((n) => (n.id === notifId ? { ...n, read: true } : n))
          );
        } catch {
          // Ignore transient error
        }
      }}
    />
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <HireLensApp />
    </AppErrorBoundary>
  );
}
