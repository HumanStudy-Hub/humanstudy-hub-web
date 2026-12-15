import { tryServiceKey } from "./try-online-config";
// Supabase access for community publishing. Writes use the service role (RLS has no write
// policies on these tables), so this module is server-only and never takes a user token.

export type ContributionStatus = "queued" | "pr_open" | "checks_failed" | "changes_requested" | "merged" | "rejected";
export type ContributionRow = {
  id: string;
  owner_id: string;
  paper_key: string;
  folder: string;
  slug: string;
  status: ContributionStatus;
  pr_url: string | null;
  pr_number: number | null;
  branch: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};
export type GithubIdentity = { owner_id: string; login: string; token_encrypted: string; scopes: string; connected_at: string };

export function storeConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && tryServiceKey());
}

export async function communityRest<T>(path: string, init: RequestInit = {}, prefer?: string): Promise<T> {
  // Production has TRY_SUPABASE_SERVICE_KEY only; tryServiceKey() is the one rule every server route uses.
  const url = process.env.SUPABASE_URL, key = tryServiceKey();
  if (!url || !key) throw new Error("SUPABASE_URL and a Supabase service key are not configured.");
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}), ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) throw new Error(`Database request failed (${response.status}).`);
  const text = await response.text();
  return (text ? JSON.parse(text) : []) as T;
}

const eq = (v: string | number) => `eq.${encodeURIComponent(String(v))}`;

export async function countRecentContributions(ownerId: string, sinceIso: string): Promise<number> {
  const rows = await communityRest<{ id: string }[]>(`contributions?select=id&owner_id=${eq(ownerId)}&created_at=gte.${encodeURIComponent(sinceIso)}`);
  return rows.length;
}

export async function insertContribution(row: Omit<ContributionRow, "created_at" | "updated_at">): Promise<void> {
  await communityRest("contributions", { method: "POST", body: JSON.stringify(row) }, "return=minimal");
}

export const CONTRIBUTIONS_PAGE_SIZE = 25;

export async function listMine(ownerId: string, page = 1): Promise<ContributionRow[]> {
  return communityRest<ContributionRow[]>(`contributions?select=*&owner_id=${eq(ownerId)}&order=created_at.desc,id.desc&limit=${CONTRIBUTIONS_PAGE_SIZE + 1}&offset=${(page - 1) * CONTRIBUTIONS_PAGE_SIZE}`);
}

export async function listOpenForPaper(paperKey: string): Promise<ContributionRow[]> {
  return communityRest<ContributionRow[]>(`contributions?select=*&paper_key=${eq(paperKey)}&status=in.(queued,pr_open,checks_failed,changes_requested)&order=created_at.desc&limit=50`);
}

export async function updateStatus(match: { prNumber?: number; branch?: string }, patch: { status: ContributionStatus; error?: string | null }): Promise<number> {
  const filters: string[] = [];
  if (match.prNumber !== undefined) filters.push(`pr_number=${eq(match.prNumber)}`);
  else if (match.branch) filters.push(`branch=${eq(match.branch)}`);
  else return 0;
  // A merged or rejected contribution is final; later events (a late failed check) must not undo it.
  filters.push("status=not.in.(merged,rejected)");
  const rows = await communityRest<{ id: string }[]>(
    `contributions?${filters.join("&")}`,
    { method: "PATCH", body: JSON.stringify({ status: patch.status, error: patch.error ?? null, updated_at: new Date().toISOString() }) },
    "return=representation",
  );
  return rows.length;
}

export async function getIdentity(ownerId: string): Promise<GithubIdentity | null> {
  const rows = await communityRest<GithubIdentity[]>(`github_identities?select=*&owner_id=${eq(ownerId)}`);
  return rows[0] ?? null;
}

export async function saveIdentity(identity: Omit<GithubIdentity, "connected_at">): Promise<void> {
  await communityRest("github_identities?on_conflict=owner_id", { method: "POST", body: JSON.stringify({ ...identity, connected_at: new Date().toISOString() }) }, "resolution=merge-duplicates,return=minimal");
}

export async function deleteIdentity(ownerId: string): Promise<void> {
  await communityRest(`github_identities?owner_id=${eq(ownerId)}`, { method: "DELETE" }, "return=minimal");
}

export async function findContribution(match: { prNumber?: number; branch?: string }): Promise<ContributionRow | null> {
  const clause = match.prNumber !== undefined ? `pr_number=${eq(match.prNumber)}`
    : match.branch ? `branch=${eq(match.branch)}` : null;
  if (!clause) return null;
  const rows = await communityRest<ContributionRow[]>(`contributions?select=*&${clause}&limit=2`);
  return rows.length === 1 ? rows[0] : null;
}

export async function findOwnedContribution(id: string, ownerId: string): Promise<ContributionRow | null> {
  const rows = await communityRest<ContributionRow[]>(`contributions?select=*&id=${eq(id)}&owner_id=${eq(ownerId)}&limit=1`);
  return rows[0] ?? null;
}

export async function refreshOwnedContributionStatus(row: ContributionRow, status: ContributionStatus): Promise<ContributionStatus> {
  if (status === row.status) return status;
  const rows = await communityRest<Pick<ContributionRow, "status">[]>(
    `contributions?select=status&id=${eq(row.id)}&owner_id=${eq(row.owner_id)}&updated_at=${eq(row.updated_at)}`,
    { method: "PATCH", body: JSON.stringify({ status, error: null, updated_at: new Date().toISOString() }) },
    "return=representation",
  );
  return rows[0]?.status ?? (await findOwnedContribution(row.id, row.owner_id))?.status ?? row.status;
}
