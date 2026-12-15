// Community submissions whose pull request is still open, for the public Library and paper pages.
// Only fields already public on the GitHub pull request leave this module: the PR title (paper title),
// the PR author's login, its number, URL, open date and review status. owner_id, folder and errors never do.
import { createHash } from "node:crypto";
import { communityRest, storeConfigured, type ContributionRow, type ContributionStatus } from "./community-store";

export type InReviewStatus = Extract<ContributionStatus, "pr_open" | "checks_failed" | "changes_requested">;
export type InReviewItem = {
  paperKey: string;
  /** The Library id this submission would publish under: paper_ + sha256(paperKey)[0:24], as lib/community-publish.ts. */
  paperId: string;
  title: string;
  submitter: string | null;
  createdAt: string;
  status: InReviewStatus;
  prNumber: number;
  prUrl: string;
};
type Row = Pick<ContributionRow, "id" | "paper_key" | "status" | "pr_number" | "branch" | "created_at">;
type Pull = { number?: number; state?: string; title?: string; html_url?: string; created_at?: string; user?: { login?: string }; head?: { ref?: string } };

const REVIEW_STATUSES: InReviewStatus[] = ["pr_open", "checks_failed", "changes_requested"];
const TTL_MS = 60_000;

export function paperIdForKey(paperKey: string): string {
  return "paper_" + createHash("sha256").update(paperKey).digest("hex").slice(0, 24);
}

/** "Community: <title> (2023) — <name>" → "<title>". The desktop app writes this title (lib/community-publish.ts). */
export function titleFromPull(title: string | undefined): string {
  let t = (title ?? "").trim().replace(/^Community:\s*/i, "");
  t = t.replace(/\s+—\s+[^—]*$/, "").replace(/\s*\((?:\d{4}|n\.d\.)\)\s*$/, "").trim();
  return t.slice(0, 300);
}

/** Joins database rows to the open pull requests. A row counts only when its PR is open on GitHub and its
 *  head branch is the row's own branch, so a stale or forged row never shows. */
export function joinInReview(rows: Row[], pulls: Pull[], repo: string): InReviewItem[] {
  const open = new Map<number, Pull>();
  for (const pull of pulls) if (pull.state === "open" && Number.isSafeInteger(pull.number)) open.set(pull.number as number, pull);
  const items: InReviewItem[] = [];
  for (const row of rows) {
    if (!REVIEW_STATUSES.includes(row.status as InReviewStatus) || !row.pr_number) continue;
    const pull = open.get(row.pr_number);
    if (!pull || !row.branch || pull.head?.ref !== row.branch || row.branch !== `community/${row.id}`) continue;
    const prUrl = `https://github.com/${repo}/pull/${row.pr_number}`;
    const login = pull.user?.login;
    items.push({
      paperKey: row.paper_key,
      paperId: paperIdForKey(row.paper_key),
      title: titleFromPull(pull.title) || row.paper_key,
      submitter: login && /^[A-Za-z0-9-]{1,39}$/.test(login) ? login : null,
      createdAt: row.created_at,
      status: row.status as InReviewStatus,
      prNumber: row.pr_number,
      prUrl,
    });
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** True when `item` is a pending version of this Library paper (by id, alias or DOI). */
export function matchesPaper(paper: { id: string; aliases?: string[]; doi?: unknown }, item: InReviewItem): boolean {
  if (paper.id === item.paperId) return true;
  const key = item.paperKey.toLowerCase();
  const identities = [...(paper.aliases ?? []), typeof paper.doi === "string" ? "doi:" + paper.doi : ""];
  return identities.some(alias => alias.toLowerCase() === key || alias.toLowerCase() === `community:${key}`);
}

async function openPulls(repo: string): Promise<Pull[]> {
  const token = process.env.GITHUB_TOKEN;
  const pulls: Pull[] = [];
  for (let page = 1; page <= 3; page++) {
    const response = await fetch(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      redirect: "error", signal: AbortSignal.timeout(5000), next: { revalidate: 60 },
    });
    if (!response.ok) throw new Error(`GitHub pulls ${response.status}`);
    const batch = (await response.json()) as Pull[];
    pulls.push(...batch);
    if (batch.length < 100) break;
  }
  return pulls;
}

let cached: { at: number; items: InReviewItem[] } | null = null;

/** Every submission in review. Fails soft: an unconfigured store or an unreachable GitHub gives []. */
export async function listInReview(now = Date.now()): Promise<InReviewItem[]> {
  if (cached && now - cached.at < TTL_MS) return cached.items;
  if (!storeConfigured()) return [];
  const repo = process.env.COMMUNITY_REPO || "HumanStudy-Hub/HumanStudy-Bench";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return [];
  try {
    const rows = await communityRest<Row[]>(
      `contributions?select=id,paper_key,status,pr_number,branch,created_at&status=in.(${REVIEW_STATUSES.join(",")})&order=created_at.desc&limit=200`,
    );
    const items = rows.length ? joinInReview(rows, await openPulls(repo), repo) : [];
    cached = { at: now, items };
    return items;
  } catch {
    return cached?.items ?? [];
  }
}

export const IN_REVIEW_LABEL: Record<InReviewStatus, string> = {
  pr_open: "Awaiting review",
  checks_failed: "Checks failed",
  changes_requested: "Changes requested",
};
