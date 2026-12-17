import type {
  AnalyzedRepoFile,
  CodePrintAxes,
  CodePrintResult,
  CommitSummary,
} from '../src/types.ts';

const GITHUB_URL_RE = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
const SHA_RE = /^[a-fA-F0-9]{7,40}$/;

const MAX_FILES = 14;
const MAX_TOTAL_CHARS = 48000;

const MANIFEST_NAMES = new Set([
  'package.json',
  'go.mod',
  'cargo.toml',
  'pyproject.toml',
  'requirements.txt',
  'pom.xml',
  'build.gradle',
  'gemfile',
  'composer.json',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'tsconfig.json',
]);

const SKIP_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico', '.pdf',
  '.zip', '.tar', '.gz', '.woff', '.woff2', '.ttf', '.eot',
  '.mp3', '.mp4', '.wav', '.webm', '.lock', '.exe', '.dll', '.so', '.dylib',
]);

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'HireLens-CodePrint',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchGitHubJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: githubHeaders() });
  if (res.status === 404) {
    throw new Error('Repository or commit SHA not found. Ensure the GitHub repository is public and the URL is exact.');
  }
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (remaining === '0') {
      throw new Error('GitHub API rate limit reached. Add GITHUB_TOKEN in Secrets or retry shortly.');
    }
    throw new Error('Access denied by GitHub API. Ensure the repository is public.');
  }
  if (!res.ok) {
    throw new Error(`GitHub API returned status ${res.status}. Please retry.`);
  }
  return (await res.json()) as T;
}

function isReadableSourceFile(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  if (
    lower.includes('node_modules/') ||
    lower.includes('dist/') ||
    lower.includes('build/') ||
    lower.includes('.git/') ||
    lower.includes('vendor/') ||
    lower.endsWith('package-lock.json') ||
    lower.endsWith('yarn.lock') ||
    lower.endsWith('pnpm-lock.yaml')
  ) {
    return false;
  }
  const dotIdx = lower.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = lower.slice(dotIdx);
    if (SKIP_EXTENSIONS.has(ext)) return false;
  }
  return true;
}

function filePriority(filePath: string): number {
  const base = filePath.split('/').pop()?.toLowerCase() ?? '';
  if (base.startsWith('readme')) return 0;
  if (MANIFEST_NAMES.has(base)) return 1;
  if (filePath.includes('/')) return 2;
  return 3;
}

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${weekNo}`;
}

export async function inspectPublicGitHubRepo(params: {
  repoUrl: string;
  commitShaInput?: string;
  requiredSkills: string[];
}): Promise<{ resolvedSha: string; codePrint: CodePrintResult }> {
  const match = GITHUB_URL_RE.exec(params.repoUrl.trim());
  if (!match) {
    throw new Error('Invalid GitHub URL. Expected format: https://github.com/owner/repository');
  }
  const [, owner, repo] = match;

  if (params.commitShaInput && params.commitShaInput.trim().length > 0) {
    if (!SHA_RE.test(params.commitShaInput.trim())) {
      throw new Error('Commit SHA must be a 7 to 40 character hex hash.');
    }
  }

  interface GitHubRepoResp {
    private: boolean;
    default_branch: string;
    size: number;
  }
  const repoInfo = await fetchGitHubJson<GitHubRepoResp>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  );
  if (repoInfo.private) {
    throw new Error('Private repositories are not supported. Make the repository public and retry.');
  }

  const targetRef = params.commitShaInput?.trim() || repoInfo.default_branch;

  interface GitHubCommitItem {
    sha: string;
    commit: {
      message: string;
      author: { name: string; date: string };
    };
  }

  const [commitsResp, languagesResp, ownerReposResp] = await Promise.all([
    fetchGitHubJson<GitHubCommitItem[]>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(targetRef)}&per_page=100`
    ),
    fetchGitHubJson<Record<string, number>>(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`
    ),
    fetchGitHubJson<Array<{ size: number }>>(
      `https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=30&sort=updated`
    ).catch(() => [{ size: repoInfo.size }]),
  ]);

  if (!Array.isArray(commitsResp) || commitsResp.length === 0) {
    throw new Error('No commits found for this repository or commit SHA.');
  }

  const resolvedSha = commitsResp[0].sha;

  interface GitTreeResp {
    tree: Array<{ path: string; type: string; size?: number }>;
  }
  const treeResp = await fetchGitHubJson<GitTreeResp>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(resolvedSha)}?recursive=1`
  );

  const candidates = (treeResp.tree ?? [])
    .filter((entry) => entry.type === 'blob' && isReadableSourceFile(entry.path) && (entry.size ?? 0) <= 200000)
    .sort((a, b) => {
      const pa = filePriority(a.path);
      const pb = filePriority(b.path);
      if (pa !== pb) return pa - pb;
      return a.path.localeCompare(b.path);
    })
    .slice(0, MAX_FILES);

  const files: AnalyzedRepoFile[] = [];
  let totalCharsRead = 0;

  for (const entry of candidates) {
    if (totalCharsRead >= MAX_TOTAL_CHARS) break;
    try {
      interface ContentResp {
        content?: string;
        encoding?: string;
      }
      const encodedPath = entry.path.split('/').map(encodeURIComponent).join('/');
      const fileData = await fetchGitHubJson<ContentResp>(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(resolvedSha)}`
      );
      if (!fileData.content || fileData.encoding !== 'base64') continue;
      let decoded = Buffer.from(fileData.content.replace(/\n/g, ''), 'base64').toString('utf-8');
      if (decoded.includes('\u0000')) continue; // skip binary
      const remainingBudget = MAX_TOTAL_CHARS - totalCharsRead;
      if (decoded.length > remainingBudget) {
        decoded = decoded.slice(0, remainingBudget);
      }
      totalCharsRead += decoded.length;
      files.push({
        path: entry.path,
        size: entry.size ?? decoded.length,
        chars: decoded.length,
        content: decoded,
      });
    } catch {
      // Skip unreadable file entry
    }
  }

  // CodePrint formulas from Prompt 2:
  const totalCommits = commitsResp.length;
  const repoCount = Math.max(1, ownerReposResp.length || 1);
  const avgRepoSizeKb =
    ownerReposResp.length > 0
      ? ownerReposResp.reduce((sum, r) => sum + (r.size || 0), 0) / ownerReposResp.length
      : repoInfo.size;
  const languageCount = Object.keys(languagesResp).length;

  const debugKeywords = /\b(fix|fixes|fixed|bug|patch|edge)\b/i;
  const debugCommits = commitsResp.filter((c) => debugKeywords.test(c.commit.message)).length;

  const cutoffMs = Date.now() - 12 * 7 * 24 * 60 * 60 * 1000;
  const activeWeeksSet = new Set<string>();
  for (const c of commitsResp) {
    const ts = Date.parse(c.commit.author.date);
    if (!Number.isNaN(ts) && ts >= cutoffMs) {
      const wk = getIsoWeekKey(c.commit.author.date);
      if (wk) activeWeeksSet.add(wk);
    }
  }
  const activeWeeks = Math.min(12, activeWeeksSet.size);

  const axes: CodePrintAxes = {
    commitFrequency: Math.min(100, Math.round((totalCommits / repoCount) * 8)),
    codeComplexity: Math.min(100, Math.round(Math.min(avgRepoSizeKb, 1000) / 10)),
    languageDiversity: Math.min(100, Math.round(languageCount * 14)),
    debugging: Math.min(100, Math.round((debugCommits / Math.max(1, totalCommits)) * 400)),
    collaboration: Math.min(100, Math.round(repoCount * 5)),
    consistency: Math.min(100, Math.round((activeWeeks / 12) * 100)),
  };

  const averageScore = Math.round(
    (axes.commitFrequency +
      axes.codeComplexity +
      axes.languageDiversity +
      axes.debugging +
      axes.collaboration +
      axes.consistency) /
      6
  );

  // Skill match: required skills found in languages or manifest/README files (not part of PRI)
  const manifestCorpus = files
    .filter((f) => {
      const base = f.path.split('/').pop()?.toLowerCase() ?? '';
      return MANIFEST_NAMES.has(base) || base.startsWith('readme');
    })
    .map((f) => f.content.toLowerCase())
    .join('\n');
  const langLower = Object.keys(languagesResp).map((l) => l.toLowerCase());

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const skill of params.requiredSkills) {
    const s = skill.trim().toLowerCase();
    if (!s) continue;
    const inLang = langLower.some((l) => l === s || l.includes(s) || s.includes(l));
    const inManifest = manifestCorpus.includes(s);
    if (inLang || inManifest) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }
  const skillMatchPercent =
    params.requiredSkills.length > 0
      ? Math.round((matchedSkills.length / params.requiredSkills.length) * 100)
      : 100;

  const commits: CommitSummary[] = commitsResp.slice(0, 15).map((c) => ({
    sha: c.sha.slice(0, 12),
    message: c.commit.message.split('\n')[0].slice(0, 140),
    author: c.commit.author.name,
    date: c.commit.author.date,
  }));

  return {
    resolvedSha,
    codePrint: {
      axes,
      averageScore,
      languages: languagesResp,
      commits,
      files,
      totalCharsRead,
      skillMatchPercent,
      matchedSkills,
      missingSkills,
      analysedAt: new Date().toISOString(),
    },
  };
}
