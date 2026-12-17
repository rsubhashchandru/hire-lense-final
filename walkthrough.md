# Security Summary

**Reviewed Files**: 19
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Verified Email Check | `server.ts` | 66 | Session token verification accepted tokens without checking for a verified email address. | Medium | Fixed | Added `if (!decoded.email || decoded.email_verified === false)` rejection in `verifyBearerUser` matching the Firestore rule requirement. |
| GitHub URL Pre-Check | `server.ts` | 353 | Non-GitHub or malformed URLs created a persistent submission record before URL validation ran. | Medium | Fixed | Validated `https://github.com/owner/repository` with a strict regex before saving a submission, returning HTTP 400 on invalid URLs. |
| Candidate Email Privacy | `server.ts` | 724 | The reviewer queue response included candidate email addresses (`userEmail`) alongside review evidence. | Medium | Fixed | Stripped `userEmail` from submissions returned by `GET /api/reviews/queue` so reviewers see only work evidence and candidate display name. |
| Flag Appeal State Guard | `server.ts` | 683 | A candidate could call the appeal endpoint on an unflagged submission and force its status to `Flagged`. | Medium | Fixed | Added `if (!submission.isFlagged)` check returning HTTP 400 before accepting an appeal explanation. |
| Review State & Cap Enforcement | `server.ts` | 769 | Peer review submission did not reject reviews on unready submissions or extra reviews beyond the 2-review or 3-review threshold. | Medium | Fixed | Restricted `POST /api/reviews` to submissions in `In review`, `Third review`, or `Flagged`, and blocked extra reviews once required reviews are complete. |
| Unsafe Invite Link Handling | `server.ts` & `src/components/DeveloperDashboardView.tsx` | 1051 / 419 | Interview invite links were only prefix-checked or rendered directly without full URL parsing. | Medium | Fixed | Parsed invite URLs with `new URL(...)` on the server to enforce `https:` and a valid host, and kept safe `https://` link rendering in `DeveloperDashboardView.tsx`. |
| Unverified Passport Publishing | `server.ts` | 1167 | A user could call `/api/passports/privacy` with invalid actions or publish an empty passport without any verified evaluation. | Low | Fixed | Strictly validated `publish | hide | remove` actions and blocked `publish` with HTTP 400 unless the owner has at least one `Verified` submission. |
| API Route Fallback | `server.ts` | 1229 | Unknown `/api/*` requests fell through to the SPA HTML handler instead of returning a JSON error. | Low | Fixed | Added `app.all('/api/*', ...)` returning HTTP 404 JSON before Vite and static HTML middleware. |
| Direct Client Write Surfaces | `firestore.rules` | 150 | Direct client `create` rules on `challenges` and `reviews` bypassed server-side invite-code and duplicate-review checks. | High | Fixed | Removed direct client `allow create` on `/challenges/{challengeId}` and `/reviews/{reviewId}`, routing all creation through the authenticated Express server. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `.env.example`, `server/gemini.ts`, `server/github.ts`, `server.ts` | `GEMINI_API_KEY`, `GITHUB_TOKEN`, `REVIEWER_INVITE_CODE`, and `RECRUITER_INVITE_CODE` are read strictly on the server via `process.env` and never bundled into client code. |
| Invite Code Comparison | `server.ts` | Reviewer and recruiter role upgrades validate invite codes with `crypto.timingSafeEqual` against configured server secrets; developers cannot self-assign roles in Firestore (`role == 'developer'` on create, immutable on update). |
| Quiz Keys & Grading | `server.ts`, `server/store.ts`, `firestore.rules` | Correct quiz answer indices are kept in server-only `quizKeys` (`firestore.rules` sets `allow read, write: if false;` on `/quiz_keys/{submissionId}`), stripped from client payloads, and graded strictly on the server. |
| Prompt Injection Defense & Verbatim Evidence | `server/gemini.ts` | Repository source files are marked as untrusted data (`system_instruction` directs the model to ignore embedded instructions), never executed, and every generated MCQ is rejected unless `evidenceQuote` appears verbatim inside `evidencePath`. |
| Audio Data Minimization | `server.ts`, `src/components/SpeakingRoundView.tsx` | Audio recordings are transcribed and scored via Gemini with `store: false` in memory only and never persisted to disk or database. |
| Public Passport Data Scoping | `server.ts`, `firestore.rules` | Passports start private (`isPublic: false`), return HTTP 403 to non-owners while private, and exclude speaking transcripts, recordings, and quiz answer details from public responses. |
| Client Code Execution & Dependencies | `server/github.ts`, `bun.lock` | GitHub inspection fetches read-only commits, languages, and up to 14 text files via HTTPS REST API without running repository code; `bun audit` verified 0 vulnerabilities across 500 packages. |

---

## PoC Verification

### 1. Privileged Role Escalation Without Server Invite Code
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role & Secret Verification |
| Impact | High |
| Affected File | `server.ts:188-213`, `firestore.rules:142-146` |
| Test Scenario | A signed-in developer sends `POST /api/auth/session` with `{ "requestedRole": "reviewer", "inviteCode": "wrong-code" }` or attempts a direct Firestore `users/{uid}` update setting `role: "recruiter"`. |

#### How It Was Fixed
Role upgrades are processed exclusively by `POST /api/auth/session`, which checks `REVIEWER_INVITE_CODE` and `RECRUITER_INVITE_CODE` using `crypto.timingSafeEqual`. Direct client writes in `firestore.rules` restrict initial user creation to `role == 'developer'` and forbid any `role` modification on updates.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `POST /api/auth/session` with `requestedRole: "reviewer"` and an invalid or missing `inviteCode`. | Token verified by `requireAuth`; enters `requestedRole === 'reviewer'` branch (`server.ts:188`). |
| 2 | `timingSafeMatch(inviteCode, process.env.REVIEWER_INVITE_CODE)` compares trimmed UTF-8 buffers with `crypto.timingSafeEqual` (`server.ts:45-51`). | Comparison returns `false` (or `403` immediately if secret is unset). |
| 3 | Server responds with HTTP `403` JSON `{ "error": "Invalid Reviewer invite code." }` without updating `db.users[uid].role`. | **Handled Safely** |

---

### 2. Self-Review & Premature / Duplicate Review Bypass
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authorization & State Transition Check |
| Impact | High |
| Affected File | `server.ts:763-788`, `firestore.rules:167-170` |
| Test Scenario | A reviewer submits `POST /api/reviews` targeting their own submission (`submission.userId === reviewerId`), or submits a direct Firestore `create` under `/reviews/{id}`, or submits a 3rd review when status is not `Third review`. |

#### How It Was Fixed
Direct client creation on `/reviews/{reviewId}` was removed from `firestore.rules`, forcing all review submissions through `POST /api/reviews`, which verifies reviewer role, blocks self-review (`403`), enforces eligible statuses (`In review`, `Third review`, `Flagged`), blocks duplicate reviews (`409`), and caps review count at 2 (or 3 when a 20+ point gap triggered `Third review`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Reviewer sends `POST /api/reviews` for their own `submissionId`. | Passes `requireAuth` and `requireRole(['reviewer'])` and loads `db.submissions[id]`. |
| 2 | Reaches ownership guard `if (submission.userId === req.authUser!.uid)` (`server.ts:763`). | Guard triggers immediately. |
| 3 | Server returns HTTP `403` (`"Reviewers cannot review their own submission."`) before saving or recalculating PRI. | **Handled Safely** |

---

### 3. Unsafe Meeting Link URL Validation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link Scheme Handling |
| Impact | Medium |
| Affected File | `server.ts:1050-1063`, `src/components/DeveloperDashboardView.tsx:419` |
| Test Scenario | A recruiter sends `POST /api/recruiter/invite` with `{ "meetingLink": "javascript:alert(document.cookie)", "date": "2027-01-12", "time": "10:00 AM" }`. |

#### How It Was Fixed
`POST /api/recruiter/invite` parses `meetingLink` via Node's `URL` constructor and requires `parsed.protocol === 'https:'` and a non-empty `parsed.hostname`. On the client, `DeveloperDashboardView.tsx` also checks `inv.meetingLink.startsWith('https://')` before rendering the `<a href>` anchor.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload arrives at `POST /api/recruiter/invite` with `meetingLink: "javascript:alert(document.cookie)"`. | Enters handler after recruiter role check. |
| 2 | `new URL(meetingLink)` sets `parsed.protocol` to `"javascript:"` (`server.ts:1051-1056`). | `validHttps` evaluates to `false`. |
| 3 | Server returns HTTP `400` (`"Provide interview date, time, and a valid https:// meeting link."`); no invitation is saved. | **Handled Safely** |

---

### 4. Unflagged Appeal State Manipulation & Unverified Passport Publication
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Business-State Guard |
| Impact | Medium |
| Affected File | `server.ts:683-686`, `server.ts:1167-1189` |
| Test Scenario | A developer sends `POST /api/submissions/:id/appeal` on a clean `In review` submission, or calls `POST /api/passports/privacy` with `{ "action": "publish" }` before any challenge is `Verified`. |

#### How It Was Fixed
The appeal route verifies `submission.isFlagged` is `true` before attaching an explanation and updating `flagStatus`, and the passport privacy route validates allowed actions (`publish`, `hide`, `remove`) and requires at least one `Verified` submission before setting `isPublic: true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated owner calls `POST /api/passports/privacy` with `{ "action": "publish" }` when all submissions are still `Analysed` or `In review`. | Passes `requireAuth` and action whitelist check (`server.ts:1167`). |
| 2 | `hasVerified` scans `db.submissions` for matching `userId`, `status === 'Verified'`, and numeric `pri` (`server.ts:1180-1182`). | Evaluates to `false`. |
| 3 | Server responds HTTP `400` (`"At least one Verified evaluation is required before publishing your Passport."`) and leaves visibility unchanged. | **Handled Safely** |

---

### 5. Public Passport Privacy & Hidden Data Isolation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Private Record & Assessment Data Exposure |
| Impact | High |
| Affected File | `server.ts:1096-1160`, `firestore.rules:189-196` |
| Test Scenario | An unauthenticated visitor or another user requests `GET /api/passports/<candidateUid>` while `passport.isPublic` is `false`, or requests a published passport checking for quiz answers or speaking transcripts. |

#### How It Was Fixed
Passports default to `isPublic: false` upon creation (`server.ts:874-881`). `GET /api/passports/:id` verifies optional caller identity and returns HTTP `403` (`{ error: 'This HireLens Passport is private.', private: true }`) unless `passport.isPublic` is `true` or `caller.uid === passport.userId`. The `PassportPublicView` projection includes only PRI, four pillar averages, latest CodePrint radar/languages, and verified challenge summaries—never quiz questions/keys, speaking transcripts, or audio.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-owner requests `GET /api/passports/<candidateUid>` while `isPublic === false`. | `caller?.uid === passport.userId` evaluates to `false` (`server.ts:1107`). |
| 2 | Guard `if (!passport.isPublic && !isOwner)` executes (`server.ts:1108`). | Returns HTTP `403` `{ private: true }` with zero candidate metrics; after `publish`, returns `PassportPublicView` omitting quiz answers and transcripts. |
| 3 | Final result | **Handled Safely** |
