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
  /** The Library paper this version was forked from, when the PR names one. */
  basePaperId?: string;
  title: string;
  submitter: string | null;
  createdAt: string;
  status: InReviewStatus;
  prNumber: number;
  prUrl: string;
};
type Row = Pick<ContributionRow, "id" | "paper_key" | "status" | "pr_number" | "branch" | "created_at">;
type Pull = { number?: number; state?: string; title?: string; body?: string | null; user?: { login?: string }; head?: { ref?: string } };

const REVIEW_STATUSES: InReviewStatus[] = ["pr_open", "checks_failed", "changes_requested"];
const TTL_MS = 60_000;
/** After this a list that could not be refreshed is dropped, so a closed PR never stays visible for long. */
const MAX_AGE_MS = 5 * 60_000;

export function paperIdForKey(paperKey: string): string {
  return "paper_" + createHash("sha256").update(paperKey).digest("hex").slice(0, 24);
}

/** "Community: <title> (2023) — <name>" → "<title>". The Hub writes this title (lib/community-publish.ts). */
export function titleFromPull(title: string | undefined): string {
  let t = (title ?? "").trim().replace(/^Community:\s*/i, "");
  t = t.replace(/\s+—\s+[^—]*$/, "").replace(/\s*\((?:\d{4}|n\.d\.)\)\s*$/, "").trim();
  return t.slice(0, 300);
}

const bodyLine = (body: string, label: string): string | null => {
  const m = new RegExp(`^- ${label}: \`([^\`\\n]{1,400})\`$`, "m").exec(body);
  return m ? m[1] : null;
};

/** Joins database rows to the open pull requests. A row counts only when its PR is open on GitHub, its head
 *  branch is the row's own branch and the PR body names the same paper key and proposal folder, so a stale or
 *  inconsistent row never shows and never attaches a PR to another paper. */
export function joinInReview(rows: Row[], pulls: Pull[], repo: string): InReviewItem[] {
  const open = new Map<number, Pull>();
  for (const pull of pulls) if (pull.state === "open" && Number.isSafeInteger(pull.number)) open.set(pull.number as number, pull);
  const items: InReviewItem[] = [];
  for (const row of rows) {
    if (!REVIEW_STATUSES.includes(row.status as InReviewStatus) || !row.pr_number) continue;
    const pull = open.get(row.pr_number);
    if (!pull || !row.branch || pull.head?.ref !== row.branch || row.branch !== `community/${row.id}`) continue;
    const body = pull.body ?? "";
    if (bodyLine(body, "Paper key") !== row.paper_key || !(bodyLine(body, "Folder") ?? "").endsWith(`/proposals/${row.id}`)) continue;
    const basePaperId = bodyLine(body, "Paper id");
    const login = pull.user?.login;
    items.push({
      paperKey: row.paper_key,
      paperId: paperIdForKey(row.paper_key),
      ...(basePaperId && /^paper_[a-f0-9]{24}$/.test(basePaperId) ? { basePaperId } : {}),
      title: titleFromPull(pull.title) || row.paper_key,
      submitter: login && /^[A-Za-z0-9-]{1,39}$/.test(login) ? login : null,
      createdAt: row.created_at,
      status: row.status as InReviewStatus,
      prNumber: row.pr_number,
      prUrl: `https://github.com/${repo}/pull/${row.pr_number}`,
    });
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type MatchablePaper = { id: string; aliases?: string[]; doi?: unknown; paperKey?: unknown; bibliography?: unknown };

/** True when `item` is a pending version of this Library paper: by the paper it was forked from, its key's id,
 *  the paper's own key, an alias or a DOI (top level or bibliography). */
export function matchesPaper(paper: MatchablePaper, item: InReviewItem): boolean {
  if (paper.id === item.paperId || (item.basePaperId && paper.id === item.basePaperId)) return true;
  const key = item.paperKey.toLowerCase();
  const bib = paper.bibliography && typeof paper.bibliography === "object" ? (paper.bibliography as { doi?: unknown }).doi : undefined;
  const identities = [
    ...(Array.isArray(paper.aliases) ? paper.aliases : []),
    typeof paper.paperKey === "string" ? paper.paperKey : "",
    typeof paper.doi === "string" ? "doi:" + paper.doi : "",
    typeof bib === "string" ? "doi:" + bib : "",
  ];
  return identities.some(alias => typeof alias === "string" && (alias.toLowerCase() === key || alias.toLowerCase() === `community:${key}`));
}

/** Open PRs, newest first, until every wanted number is found (at most 10 pages). */
async function openPulls(repo: string, wanted: Set<number>): Promise<Pull[]> {
  const token = process.env.GITHUB_TOKEN;
  const pulls: Pull[] = [];
  const missing = new Set(wanted);
  for (let page = 1; page <= 10 && missing.size; page++) {
    const response = await fetch(`https://api.github.com/repos/${repo}/pulls?state=open&sort=created&direction=desc&per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      redirect: "error", signal: AbortSignal.timeout(5000), cache: "no-store",
    });
    if (!response.ok) throw new Error(`GitHub pulls ${response.status}`);
    const batch = (await response.json()) as Pull[];
    for (const pull of batch) { pulls.push(pull); if (typeof pull.number === "number") missing.delete(pull.number); }
    if (batch.length < 100) break;
  }
  return pulls;
}

let cached: { at: number; items: InReviewItem[] } | null = null;
let failedAt = Number.NEGATIVE_INFINITY;
let inflight: Promise<InReviewItem[]> | null = null;

async function refresh(now: number): Promise<InReviewItem[]> {
  const repo = process.env.COMMUNITY_REPO || "HumanStudy-Hub/HumanStudy-Bench";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return [];
  try {
    const rows = await communityRest<Row[]>(
      `contributions?select=id,paper_key,status,pr_number,branch,created_at&status=in.(${REVIEW_STATUSES.join(",")})&order=created_at.desc&limit=500`,
      { signal: AbortSignal.timeout(4000) },
    );
    const wanted = new Set(rows.map(row => row.pr_number).filter((n): n is number => typeof n === "number"));
    const items = wanted.size ? joinInReview(rows, await openPulls(repo, wanted), repo) : [];
    cached = { at: now, items };
    return items;
  } catch {
    // Back off for a TTL so a GitHub rate limit or database outage is not hammered by every page view.
    failedAt = now;
    return cached && now - cached.at < MAX_AGE_MS ? cached.items : [];
  }
}

/** Every submission in review. Fails soft: an unconfigured store or an unreachable GitHub gives []. */
export async function listInReview(now = Date.now()): Promise<InReviewItem[]> {
  if (cached && now - cached.at < TTL_MS) return cached.items;
  if (!storeConfigured()) return [];
  if (now - failedAt < TTL_MS) return cached && now - cached.at < MAX_AGE_MS ? cached.items : [];
  inflight ??= refresh(now).finally(() => { inflight = null; });
  return inflight;
}

export const IN_REVIEW_LABEL: Record<InReviewStatus, string> = {
  pr_open: "Awaiting review",
  checks_failed: "Checks failed",
  changes_requested: "Changes requested",
};
