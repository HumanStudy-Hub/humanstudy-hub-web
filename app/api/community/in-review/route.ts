import { NextResponse } from "next/server";
import { listInReview, matchesPaper } from "@/lib/community-in-review";

export const dynamic = "force-dynamic";

// Public: submissions whose GitHub pull request is still open. Only PR-public fields (title, author login,
// number, URL, date, status). ?paperKey= narrows to one paper key or Library paper id.
export async function GET(request: Request) {
  const filter = new URL(request.url).searchParams.get("paperKey")?.trim().slice(0, 400) || "";
  let items = await listInReview();
  if (filter) items = items.filter(item => item.paperKey.toLowerCase() === filter.toLowerCase() || matchesPaper({ id: filter }, item));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=120" } });
}
