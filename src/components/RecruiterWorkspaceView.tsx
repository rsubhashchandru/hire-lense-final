import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, PlusCircle, Scale, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ChallengeItem, HireLensUser, InvitationItem, SubmissionItem } from '../types';
import { AppHeader } from './AppHeader';
import { RadarChart } from './RadarChart';

interface RecruiterWorkspaceViewProps {
  user: HireLensUser;
  challenges: ChallengeItem[];
  darkMode: boolean;
  onToggleTheme: () => void;
  onSwitchAccountRole: () => void;
  onChallengeCreated: (challenge: ChallengeItem) => void;
  onOpenPassport: (passportId: string) => void;
}

export function RecruiterWorkspaceView({
  user,
  challenges,
  darkMode,
  onToggleTheme,
  onSwitchAccountRole,
  onChallengeCreated,
  onOpenPassport,
}: RecruiterWorkspaceViewProps) {
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([]);
  const [invitations, setInvitations] = useState<InvitationItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Create challenge state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [difficulty, setDifficulty] = useState<'Medium' | 'Hard'>('Hard');
  const [skillsInput, setSkillsInput] = useState('');
  const [description, setDescription] = useState('');
  const [requirementsInput, setRequirementsInput] = useState('');
  const [deadline, setDeadline] = useState('Dec 31, 2026');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Filters
  const [skillFilter, setSkillFilter] = useState('');
  const [minPri, setMinPri] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Side-by-side comparison
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    candidateA: SubmissionItem;
    candidateB: SubmissionItem;
    advice: {
      strengthsA: string[];
      gapsA: string[];
      strengthsB: string[];
      gapsB: string[];
      interviewQuestions: string[];
    };
  } | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);

  // Interview invite dialog
  const [inviteSub, setInviteSub] = useState<SubmissionItem | null>(null);
  const [invDate, setInvDate] = useState('2027-01-12');
  const [invTime, setInvTime] = useState('10:00 AM');
  const [invLink, setInvLink] = useState('https://meet.google.com/');
  const [invMessage, setInvMessage] = useState('');
  const [invSending, setInvSending] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  async function loadRecruiterData() {
    setLoading(true);
    setCompareError(null);
    try {
      const res = await apiRequest<{
        submissions: SubmissionItem[];
        invitations: InvitationItem[];
      }>('/api/recruiter/submissions');
      setSubmissions(res.submissions);
      setInvitations(res.invitations);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Failed to load recruiter submissions.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRecruiterData();
  }, []);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (minPri.trim()) {
        const minVal = Number(minPri);
        if (!Number.isNaN(minVal) && (s.pri ?? -1) < minVal) return false;
      }
      if (skillFilter.trim()) {
        const q = skillFilter.trim().toLowerCase();
        const langs = Object.keys(s.codePrint?.languages ?? {}).map((l) => l.toLowerCase());
        const matched = (s.codePrint?.matchedSkills ?? []).map((m) => m.toLowerCase());
        if (!langs.some((l) => l.includes(q)) && !matched.some((m) => m.includes(q))) {
          return false;
        }
      }
      return true;
    });
  }, [submissions, statusFilter, minPri, skillFilter]);

  async function handleCreateChallenge(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const requirements = requirementsInput
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);

      const res = await apiRequest<{ challenge: ChallengeItem }>('/api/challenges', {
        method: 'POST',
        body: {
          title,
          roleTitle,
          difficulty,
          skills,
          description,
          requirements,
          deadline,
        },
      });
      onChallengeCreated(res.challenge);
      setTitle('');
      setRoleTitle('');
      setSkillsInput('');
      setDescription('');
      setRequirementsInput('');
      setShowCreateForm(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create challenge.');
    } finally {
      setCreating(false);
    }
  }

  function toggleCompareId(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  async function handleRunComparison() {
    if (compareIds.length !== 2) return;
    setComparing(true);
    setCompareError(null);
    try {
      const res = await apiRequest<{
        candidateA: SubmissionItem;
        candidateB: SubmissionItem;
        advice: {
          strengthsA: string[];
          gapsA: string[];
          strengthsB: string[];
          gapsB: string[];
          interviewQuestions: string[];
        };
      }>('/api/recruiter/compare', {
        method: 'POST',
        body: {
          submissionIdA: compareIds[0],
          submissionIdB: compareIds[1],
        },
      });
      setCompareResult(res);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  }

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteSub) return;
    setInvSending(true);
    setInvError(null);
    try {
      const res = await apiRequest<{ invitation: InvitationItem }>('/api/recruiter/invite', {
        method: 'POST',
        body: {
          submissionId: inviteSub.id,
          date: invDate,
          time: invTime,
          meetingLink: invLink,
          message: invMessage,
        },
      });
      setInvitations((prev) => [res.invitation, ...prev]);
      setInviteSub(null);
      setInvMessage('');
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Failed to send invite.');
    } finally {
      setInvSending(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader
        brandTitle="HireLens"
        title={`Recruiter Workspace · ${user.displayName}`}
        darkMode={darkMode}
        onToggleTheme={onToggleTheme}
        rightAction={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" aria-hidden="true" />
              <span>{showCreateForm ? 'Close Form' : 'Create Challenge'}</span>
            </button>
            <button
              type="button"
              onClick={onSwitchAccountRole}
              className="px-4 py-1.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
            >
              Account
            </button>
          </div>
        }
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 lg:px-6 py-8 flex flex-col gap-8">
        {/* Create Challenge Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateChallenge}
            className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-4 anim-enter"
          >
            <h2 className="font-headline text-[20px] font-semibold">Create Engineering Challenge</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold">Title</span>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Distributed Rate Limiter"
                  className="px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold">Role</span>
                <input
                  required
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="Backend Engineer"
                  className="px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold">Difficulty &amp; Deadline</span>
                <div className="flex gap-2">
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as 'Medium' | 'Hard')}
                    className="px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                  >
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                  <input
                    required
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    placeholder="Dec 31, 2026"
                    className="flex-1 px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                  />
                </div>
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold">Required Skills (comma-separated)</span>
              <input
                required
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                placeholder="TypeScript, Go, Redis, Docker"
                className="px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold">Challenge Description</span>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the system constraints, edge cases, and expected deliverables..."
                className="px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[13px] font-semibold">Requirements (optional, one per line)</span>
              <textarea
                rows={2}
                value={requirementsInput}
                onChange={(e) => setRequirementsInput(e.target.value)}
                placeholder="Include a clear README.md with test instructions"
                className="px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
              />
            </label>

            {createError && (
              <div role="alert" className="text-[13px] text-flagged font-medium">
                {createError}
              </div>
            )}

            <button
              type="submit"
              disabled={creating}
              className="self-start px-6 py-2.5 rounded-full bg-verified text-on-verified text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {creating ? 'Publishing...' : 'Publish Challenge'}
            </button>
          </form>
        )}

        {/* Active Challenges Count Strip */}
        <section className="bg-sage/25 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline text-[24px] font-bold">Candidate Evaluation &amp; Ranking</h1>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Filter by required skills, PRI, and status. Select two candidates for side-by-side comparison. AI insights are advice only—you make the hiring decision.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="px-4 py-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-mono text-[18px] tabular-nums">{challenges.length}</span>{' '}
              <span className="text-[12px]">Challenges</span>
            </div>
            <div className="px-4 py-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-mono text-[18px] tabular-nums">{submissions.length}</span>{' '}
              <span className="text-[12px]">Submissions</span>
            </div>
          </div>
        </section>

        {/* Filters & Compare Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              placeholder="Filter by skill (e.g. TypeScript)"
              className="px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={minPri}
              onChange={(e) => setMinPri(e.target.value)}
              placeholder="Min PRI"
              className="w-28 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-mono"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
            >
              <option value="all">All Statuses</option>
              <option value="Verified">Verified</option>
              <option value="In review">In review</option>
              <option value="Third review">Third review</option>
              <option value="Flagged">Flagged</option>
            </select>
          </div>

          <button
            type="button"
            disabled={compareIds.length !== 2 || comparing}
            onClick={handleRunComparison}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-light-tertiary dark:bg-accent text-light-on-tertiary dark:text-on-accent text-[13px] font-semibold disabled:opacity-45 cursor-pointer"
          >
            <Scale className="w-4 h-4" aria-hidden="true" />
            <span>
              {comparing ? 'Comparing...' : `Compare Selected (${compareIds.length}/2)`}
            </span>
          </button>
        </section>

        {/* Ranked Submissions Table */}
        {loading ? (
          <div className="p-8 text-center">Loading submissions...</div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-10 text-center">
            <p className="font-headline text-[17px] font-semibold">No submissions match your filters</p>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Publish a challenge so developers can submit public GitHub repositories.
            </p>
          </div>
        ) : (
          <div className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th className="py-3 px-4">Compare</th>
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Challenge</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Skill Match</th>
                  <th className="py-3 px-4 text-right">PRI</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-[13px]">
                {filteredSubmissions.map((s) => {
                  const isChecked = compareIds.includes(s.id);
                  return (
                    <tr key={s.id}>
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCompareId(s.id)}
                          aria-label={`Select ${s.userName} for comparison`}
                          className="h-4 w-4 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold">{s.userName}</div>
                        <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {s.userEmail}
                        </div>
                      </td>
                      <td className="py-3 px-4">{s.challengeTitle}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            s.status === 'Verified'
                              ? 'bg-verified-container text-on-verified-container'
                              : s.status === 'Flagged'
                              ? 'bg-flagged-container text-on-flagged-container'
                              : 'bg-pending-container text-on-pending-container'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {s.codePrint ? `${s.codePrint.skillMatchPercent}%` : 'Pending'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {typeof s.pri === 'number' ? s.pri : 'Pending'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenPassport(s.userId)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            Passport
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInviteSub(s);
                              setInvError(null);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-verified text-on-verified text-[12px] font-semibold cursor-pointer"
                          >
                            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                            Invite
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Comparison Panel */}
        {compareError && (
          <div role="alert" className="p-4 rounded-xl bg-flagged-container text-on-flagged-container text-[13px]">
            {compareError}
          </div>
        )}

        {compareResult && (
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 lg:p-8 flex flex-col gap-6 anim-enter">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
              <div>
                <h2 className="font-headline text-[20px] font-semibold">
                  Side-by-Side Comparison
                </h2>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  AI-suggested strengths, gaps, and interview questions are advice only—no automated hire or reject verdict is issued.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareResult(null)}
                className="text-[13px] font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex justify-center">
                {compareResult.candidateA.codePrint && compareResult.candidateB.codePrint ? (
                  <RadarChart
                    primary={{
                      label: compareResult.candidateA.userName,
                      axes: compareResult.candidateA.codePrint.axes,
                      strokeColor: '#0F766E',
                      fillColor: 'rgba(15, 118, 110, 0.22)',
                    }}
                    secondary={{
                      label: compareResult.candidateB.userName,
                      axes: compareResult.candidateB.codePrint.axes,
                      strokeColor: '#B45309',
                      fillColor: 'rgba(180, 83, 9, 0.16)',
                    }}
                  />
                ) : (
                  <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    CodePrint radar unavailable for one candidate.
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    sub: compareResult.candidateA,
                    strengths: compareResult.advice.strengthsA,
                    gaps: compareResult.advice.gapsA,
                  },
                  {
                    sub: compareResult.candidateB,
                    strengths: compareResult.advice.strengthsB,
                    gaps: compareResult.advice.gapsB,
                  },
                ].map(({ sub, strengths, gaps }) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-headline text-[16px] font-semibold">
                        {sub.userName}
                      </span>
                      <span className="font-mono text-[14px] font-semibold tabular-nums">
                        PRI {sub.pri ?? 'Pending'}
                      </span>
                    </div>
                    <div className="text-[12px] font-mono tabular-nums space-y-1">
                      <div>Peer Review: {sub.peerReviewScore ?? 'Pending'}</div>
                      <div>Quiz: {sub.quizScore ?? 'Pending'}</div>
                      <div>CodePrint: {sub.codePrint?.averageScore ?? 'Pending'}</div>
                      <div>Speaking: {sub.speakingScore ?? 'Pending'}</div>
                      <div>Skill Match: {sub.codePrint?.skillMatchPercent ?? 0}%</div>
                    </div>
                    <div>
                      <div className="text-[12px] font-semibold mb-1">Strengths</div>
                      <ul className="list-disc pl-4 text-[12px] space-y-0.5">
                        {strengths.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[12px] font-semibold mb-1">Gaps</div>
                      <ul className="list-disc pl-4 text-[12px] space-y-0.5">
                        {gaps.map((g) => (
                          <li key={g}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low">
              <div className="text-[13px] font-semibold mb-2">
                Suggested Follow-Up Interview Questions (Advice Only)
              </div>
              <ul className="list-disc pl-5 text-[13px] space-y-1">
                {compareResult.advice.interviewQuestions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Sent Invitations */}
        {invitations.length > 0 && (
          <section className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 flex flex-col gap-3">
            <h2 className="font-headline text-[18px] font-semibold">Sent Interview Invitations</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low flex items-center justify-between gap-3 text-[13px]"
                >
                  <div>
                    <div className="font-semibold">
                      {inv.candidateName} · {inv.challengeTitle}
                    </div>
                    <div className="font-mono text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {inv.date} at {inv.time}
                    </div>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-verified shrink-0" aria-hidden="true" />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interview Invite Modal */}
        {inviteSub && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <form
              onSubmit={handleSendInvite}
              className="bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-xl p-6 max-w-md w-full flex flex-col gap-4 shadow-lg"
            >
              <h2 className="font-headline text-[20px] font-semibold">
                Invite {inviteSub.userName}
              </h2>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Send an interview invitation for {inviteSub.challengeTitle}.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Date</span>
                  <input
                    type="date"
                    required
                    value={invDate}
                    onChange={(e) => setInvDate(e.target.value)}
                    className="px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold">Time</span>
                  <input
                    type="text"
                    required
                    value={invTime}
                    onChange={(e) => setInvTime(e.target.value)}
                    className="px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Meeting Link (https://)</span>
                <input
                  type="url"
                  required
                  value={invLink}
                  onChange={(e) => setInvLink(e.target.value)}
                  className="px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[12px]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Message</span>
                <textarea
                  rows={2}
                  value={invMessage}
                  onChange={(e) => setInvMessage(e.target.value)}
                  placeholder="Optional note for the candidate..."
                  className="px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px]"
                />
              </label>

              {invError && <p className="text-[13px] text-flagged">{invError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteSub(null)}
                  className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={invSending}
                  className="px-5 py-2 rounded-full bg-verified text-on-verified text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {invSending ? 'Sending...' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
