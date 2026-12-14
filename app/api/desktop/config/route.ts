import { hostedQuotaEnvironment } from "@/lib/hosted-model-quota";
import { BOUNDED_HOSTED_MODELS } from "@/lib/try-dev-model-budget";
import { NextResponse } from "next/server";
import { DESKTOP_DEFAULT_MODEL, DESKTOP_MODELS } from "@/lib/desktop-access";
import { NATIVE_MESSAGE_MODELS } from "@/lib/anthropic-messages-budget";
import { isDevPreview } from "@/lib/try-dev-models";

export const runtime = "nodejs";

/** Public values the desktop app needs to sign in to the same Supabase project as the website. */
export async function GET() {
  const supabaseUrl = process.env.SUPABASE_URL, supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const models = hostedQuotaEnvironment() ? DESKTOP_MODELS.filter(model => BOUNDED_HOSTED_MODELS.includes(model)) : DESKTOP_MODELS;
  if (hostedQuotaEnvironment() && !models.includes(DESKTOP_DEFAULT_MODEL)) return NextResponse.json({ error: "Hosted default model needs an explicitly configured, reviewed price bound" }, { status: 503 });
  const defaultModel = DESKTOP_DEFAULT_MODEL;
  // Models the native Anthropic route (/api/desktop/v1/messages) serves. It never forwards without a reservation,
  // so it is offered only where an allowance is configured; older apps ignore the field.
  const nativeMessages = hostedQuotaEnvironment() || (isDevPreview() && process.env.TRY_DEV_MANAGED_MODELS === "1") ? models.filter(model => NATIVE_MESSAGE_MODELS.includes(model)) : [];
  return NextResponse.json({ supabaseUrl, supabaseKey, defaultModel, models, nativeMessages, ...(process.env.STUDIO_AUTH_ORIGIN ? { authOrigin: process.env.STUDIO_AUTH_ORIGIN } : {}) }, { headers: { "Cache-Control": "public, max-age=300" } });
}
