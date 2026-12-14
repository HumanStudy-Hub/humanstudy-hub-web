// Anthropic Messages requests from HumanStudy Desktop's assistant, forwarded unchanged (native format) to
// OpenRouter's /api/v1/messages. The proxy only authenticates, sizes a reservation that can never be below the
// request's real cost, and settles from OpenRouter's reported usage.cost (lib/provider-usage-settlement.ts).
//
// Why a worst case and not a guess: an actual cost above its reservation revokes the account and the shared pool
// (online_settle_account_model_budget). So every input token is priced at the dearest rate a request can reach:
// Claude Haiku 5.5 is 0.10/0.50 USD per million tokens (verified 2026-12-14 from OpenRouter usage.cost), 5x past
// 100,000 input tokens (long context), and a 1-hour cache write costs 2x input. Worst input rate 1.00, output 2.50;
// reserved at 1.2x that. The reservation is a hold: the unused part is refunded on settlement.

type Price = { input: number; output: number };
const PRICES = new Map<string, Price>([
  ["anthropic/claude-haiku-5.5", { input: 1.2, output: 3.0 }],
]);
export const NATIVE_MESSAGE_MODELS = [...PRICES.keys()];

export const MAX_OUTPUT_TOKENS = 32_768;
const FORMAT_OVERHEAD_TOKENS = 4096;
// An image is billed by its pixels; Claude downsizes to about 1.15 megapixels, about 1,600 tokens.
const IMAGE_TOKENS = 5000;
// A PDF page is billed as its text plus a page image (about 1,500-3,000 tokens; 60,878 tokens measured for a
// 110 KB, 16-page paper). Its base64 size alone is not a bound for sparse pages, so the larger of the two counts.
const PDF_PAGE_TOKENS = 6000;
const MIN_PDF_TOKENS = 50_000;
const DATA = /^[A-Za-z0-9+/]+={0,2}$/;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const TOP_LEVEL = new Set([
  "model", "messages", "system", "max_tokens", "stream", "tools", "tool_choice", "temperature", "top_p", "top_k",
  "stop_sequences", "metadata", "thinking", "cache_control",
]);

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Pages of a PDF, counted from its page objects; 0 when they sit in compressed object streams. */
export function pdfPages(base64: string): number {
  const text = Buffer.from(base64, "base64").toString("latin1");
  return (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

type Sizing = { tokens: number; ok: boolean };

/** Walks the request: text counts by its UTF-8 bytes (never fewer than its tokens); pictures and PDFs by their
 *  worst-case billing. Refuses what cannot be sized: URL or file-id sources, other binary kinds. */
function size(value: unknown, s: Sizing): void {
  if (!s.ok) return;
  if (typeof value === "string") { s.tokens += Buffer.byteLength(value); return; }
  if (Array.isArray(value)) { for (const v of value) size(v, s); return; }
  if (!isRecord(value)) { s.tokens += 8; return; }
  if ((value.type === "image" || value.type === "document") && isRecord(value.source)) {
    const src = value.source;
    if (src.type === "text" && typeof src.data === "string") { s.tokens += Buffer.byteLength(src.data) + 64; return; }
    if (src.type !== "base64" || typeof src.data !== "string" || !DATA.test(src.data)) { s.ok = false; return; }
    if (value.type === "image") {
      if (!IMAGE_TYPES.has(String(src.media_type))) { s.ok = false; return; }
      s.tokens += IMAGE_TOKENS;
    } else {
      if (src.media_type !== "application/pdf") { s.ok = false; return; }
      s.tokens += Math.max(src.data.length, pdfPages(src.data) * PDF_PAGE_TOKENS, MIN_PDF_TOKENS);
    }
    for (const [k, v] of Object.entries(value)) if (k !== "source") size(v, s);
    return;
  }
  for (const [k, v] of Object.entries(value)) { s.tokens += Buffer.byteLength(k); size(v, s); }
}

export type BoundedMessages = { wire: string; model: string; reservationMicrousd: number; stream: boolean };

/** The request to forward (unchanged apart from attribution) and its reservation, or a reason it is refused. */
export function boundedMessages(body: unknown, userId: string): BoundedMessages | { refused: string } {
  if (!isRecord(body) || typeof body.model !== "string" || !Array.isArray(body.messages) || !body.messages.length)
    return { refused: "A model and messages are required" };
  const price = PRICES.get(body.model);
  if (!price) return { refused: "Model not available" };
  const extra = Object.keys(body).find(k => !TOP_LEVEL.has(k));
  if (extra) return { refused: `Unsupported field: ${extra}` };
  const maxTokens = body.max_tokens;
  if (typeof maxTokens !== "number" || !Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS)
    return { refused: `max_tokens must be 1-${MAX_OUTPUT_TOKENS}` };
  if (body.stream !== undefined && typeof body.stream !== "boolean") return { refused: "stream must be a boolean" };
  if (isRecord(body.thinking) && typeof body.thinking.budget_tokens === "number" && body.thinking.budget_tokens > maxTokens)
    return { refused: "thinking budget exceeds max_tokens" };
  const s: Sizing = { tokens: 0, ok: true };
  for (const key of ["system", "messages", "tools", "tool_choice"]) size(body[key], s);
  if (!s.ok) return { refused: "Pictures and PDFs must be inline base64 (PNG, JPEG, GIF, WebP or PDF)" };
  const inputTokens = s.tokens + FORMAT_OVERHEAD_TOKENS;
  const reservationMicrousd = Math.ceil(inputTokens * price.input + maxTokens * price.output);
  if (!Number.isSafeInteger(reservationMicrousd) || reservationMicrousd > 2_000_000_000) return { refused: "Request too large to reserve" };
  // Attribution without an email; OpenRouter's abuse/usage identifier.
  const metadata = { ...(isRecord(body.metadata) ? body.metadata : {}), user_id: `hsd:${userId}` };
  return { wire: JSON.stringify({ ...body, metadata }), model: body.model, reservationMicrousd, stream: body.stream === true };
}
