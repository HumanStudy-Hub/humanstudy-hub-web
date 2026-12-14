import { withProviderUsageSettlement } from "@/lib/provider-usage-settlement";
import { hostedQuotaEnvironment, reserveHostedCompletion, settleHostedCompletion } from "@/lib/hosted-model-quota";
import { readBoundedText } from "@/lib/bounded-request";
import { NextResponse } from "next/server";
import { bearer, DESKTOP_MODELS, verifyDesktopKey } from "@/lib/desktop-access";
import { devModelAccess, isDevPreview } from "@/lib/try-dev-models";
import { reserveDevCompletion } from "@/lib/try-dev-model-budget";
import { boundedMessages } from "@/lib/anthropic-messages-budget";

export const runtime = "nodejs";
export const maxDuration = 300;

// Vercel refuses function bodies over 4.5 MB.
const MAX_BODY = 4_000_000;

const error = (status: number, type: string, message: string) =>
  NextResponse.json({ type: "error", error: { type, message } }, { status });

/** Anthropic Messages for HumanStudy Desktop's assistant, forwarded unchanged to OpenRouter's native
 * /api/v1/messages with the server's key: PDFs, pictures, tools and prompt caching work as with an own key.
 * Every request is reserved at its worst-case cost and settled from OpenRouter's usage.cost. */
export async function POST(request: Request) {
  // @ai-sdk/anthropic sends the key as x-api-key; other clients send a bearer token.
  const userId = verifyDesktopKey(bearer(request) ?? request.headers.get("x-api-key"));
  if (!userId) return error(401, "authentication_error", "Invalid or expired desktop key");
  const dev = isDevPreview();
  const quota = hostedQuotaEnvironment();
  if (process.env.HOSTED_MODEL_QUOTAS && process.env.HOSTED_MODEL_QUOTAS !== "0" && !quota) return error(503, "api_error", "Hosted allowance configuration is unavailable");
  if (process.env.VERCEL_ENV === "preview" && (!dev || (!quota && !devModelAccess(userId)))) return error(503, "api_error", "Dev model access is disabled for this account");
  // Unlike chat completions, this route never forwards unreserved: a native request can carry whole PDFs.
  if (!dev && !quota) return error(503, "api_error", "Hosted allowance is not configured for native requests");
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return error(503, "api_error", "Hosted models are not configured");
  let raw: string | null;
  try { raw = await readBoundedText(request, MAX_BODY); } catch { return error(400, "invalid_request_error", "Invalid request body"); }
  if (raw === null) return error(413, "request_too_large", "Request too large: a PDF read into this conversation makes every later request too large. Start a new conversation and render the pages you need instead.");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return error(400, "invalid_request_error", "Invalid JSON"); }
  const model = body && typeof body === "object" && "model" in body ? (body as { model: unknown }).model : undefined;
  if (typeof model !== "string" || !DESKTOP_MODELS.includes(model)) return error(400, "invalid_request_error", `Model not available. Use one of: ${DESKTOP_MODELS.join(", ")}`);
  const bounded = boundedMessages(body, userId);
  if ("refused" in bounded) return error(400, "invalid_request_error", bounded.refused);
  // The dev budget never refunds, so a PDF's whole-window hold would be spent outright.
  if (bounded.pdf && !quota) return error(400, "invalid_request_error", "PDFs are not sent on this deployment. Render the pages you need (hs-pdf render) and read those pictures.");
  const reserved = quota
    ? await reserveHostedCompletion(userId, bounded.model, bounded.reservationMicrousd, request.signal)
    : await reserveDevCompletion(userId, bounded.model, bounded.reservationMicrousd, request.signal);
  if (!reserved) return error(429, "rate_limit_error", bounded.pdf
    ? "Hosted model allowance is too low for a request carrying a whole PDF (about 1.30 USD is held while it runs, then refunded). Start a new conversation and render only the pages you need; saved work is unchanged."
    : "Hosted model allowance is unavailable or exhausted; saved work is unchanged");
  const reservationId = quota && typeof reserved === "string" ? reserved : undefined;
  if (reservationId) console.log(JSON.stringify({ event: "hosted_model_reserved", reservationId, user: userId, environment: quota, model: bounded.model, route: "messages" }));
  let upstream: Response;
  try {
    upstream = await fetch("https://openrouter.ai/api/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "anthropic-version": "2023-06-01", "HTTP-Referer": "https://humanstudy-hub.com", "X-Title": "HumanStudy Desktop" },
      body: bounded.wire,
      signal: request.signal,
    });
  } catch {
    // Nothing reached the provider in a way we can settle; the reservation is retained (never under-counted).
    console.log(JSON.stringify({ event: "hosted_model_accounting", reservationId, state: "retained", reason: "upstream_fetch_failed" }));
    return error(502, "api_error", "The model provider could not be reached. Try again.");
  }
  console.log(JSON.stringify({ event: "desktop_llm", reservationId, upstreamRequestId: upstream.headers.get("x-generation-id") ?? undefined, user: userId, model: bounded.model, stream: bounded.stream, status: upstream.status, route: "messages" }));
  const responseBody = reservationId ? withProviderUsageSettlement(upstream, {
    streaming: bounded.stream, signal: request.signal, format: "anthropic",
    settle: actual => settleHostedCompletion(reservationId, actual),
    report: outcome => console.log(JSON.stringify({ event: "hosted_model_accounting", reservationId, route: "messages", ...outcome })),
  }) : upstream.body;
  return new Response(responseBody, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("content-type") || "application/json", "Cache-Control": "no-store", ...(reservationId ? { "x-humanstudy-request-id": reservationId } : {}) },
  });
}
