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
// A PDF's billing (extracted text plus a picture of every page) has no bound we can compute from its bytes: its
// pages may sit in compressed object streams and a page's text is unbounded. So a request carrying any PDF is
// reserved at the model's whole input window (OpenRouter lists 1,000,000 tokens for Claude Haiku 5.5). The
// assistant normally renders the pages it needs instead; a PDF in the conversation is the rare, dear case.
const MODEL_INPUT_WINDOW = 1_000_000;
const DATA = /^[A-Za-z0-9+/]+={0,2}$/;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const MAX_NODES = 200_000;
const MAX_DEPTH = 64;

const TOP_LEVEL = ["model", "messages", "system", "max_tokens", "stream", "tools", "tool_choice", "temperature", "top_p",
  "top_k", "stop_sequences", "metadata", "thinking", "cache_control"] as const;
// Only client tools: server tools (web search, code execution, ...) bill outside any reservation we can size.
// Every field @ai-sdk/anthropic (3.0.x) writes for a client tool: eager_input_streaming is on by default; strict,
// defer_loading, allowed_callers and input_examples are optional. All bytes are reserved like any other input.
const TOOL_KEYS = new Set(["name", "description", "input_schema", "cache_control", "type", "eager_input_streaming",
  "strict", "defer_loading", "allowed_callers", "input_examples"]);
// Content blocks the assistant exchanges; server-tool blocks and anything else are refused.
const BLOCK_TYPES = new Set(["text", "image", "document", "tool_use", "tool_result", "thinking", "redacted_thinking"]);

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Bounded structure walk (iterative): refuses deep or huge bodies instead of overflowing the stack. */
function shapeOk(value: unknown): boolean {
  const stack: [unknown, number][] = [[value, 0]];
  let nodes = 0;
  while (stack.length) {
    const [v, depth] = stack.pop()!;
    if (depth > MAX_DEPTH) return false;
    const children = Array.isArray(v) ? v : isRecord(v) ? Object.values(v) : null;
    if (!children) continue;
    // Counted before they are queued, so a wide array cannot allocate past the limit.
    nodes += children.length;
    if (nodes > MAX_NODES) return false;
    for (const x of children) stack.push([x, depth + 1]);
  }
  return true;
}

type Media = { pictures: number; pdf: boolean; base64Bytes: number; ok: boolean };

/** A content block's media, at its schema position only (message content and tool_result content). */
function block(b: unknown, m: Media, nested = false): void {
  if (!m.ok) return;
  if (!isRecord(b) || typeof b.type !== "string" || !BLOCK_TYPES.has(b.type)) { m.ok = false; return; }
  if (b.type === "tool_result") {
    if (nested) { m.ok = false; return; }
    if (Array.isArray(b.content)) for (const x of b.content) block(x, m, true);
    else if (b.content !== undefined && typeof b.content !== "string") m.ok = false;
    return;
  }
  if (b.type !== "image" && b.type !== "document") return;
  const src = b.source;
  if (!isRecord(src)) { m.ok = false; return; }
  if (b.type === "document" && src.type === "text" && typeof src.data === "string") return; // counted as text bytes
  if (src.type !== "base64" || typeof src.data !== "string" || !DATA.test(src.data)) { m.ok = false; return; }
  if (b.type === "image") {
    if (typeof src.media_type !== "string" || !IMAGE_TYPES.has(src.media_type)) { m.ok = false; return; }
    m.pictures++;
  } else {
    if (src.media_type !== "application/pdf") { m.ok = false; return; }
    m.pdf = true;
  }
  m.base64Bytes += src.data.length;
}

export type BoundedMessages = { wire: string; model: string; reservationMicrousd: number; stream: boolean; pdf: boolean };

/** The request to forward (only its validated fields, plus attribution) and its reservation, or why it is refused.
 *  Input is sized from the whole serialized request: every byte that is not inline media counts as a token
 *  (UTF-8 bytes never undercount tokens), pictures at their billing ceiling, any PDF at the input window. */
export function boundedMessages(body: unknown, userId: string): BoundedMessages | { refused: string } {
  if (!isRecord(body) || typeof body.model !== "string" || !Array.isArray(body.messages) || !body.messages.length)
    return { refused: "A model and messages are required" };
  const price = PRICES.get(body.model);
  if (!price) return { refused: "Model not available" };
  const extra = Object.keys(body).find(k => !(TOP_LEVEL as readonly string[]).includes(k));
  if (extra !== undefined) return { refused: `Unsupported field: ${extra || "(empty)"}` };
  if (!shapeOk(body)) return { refused: "Request structure is too deep or too large" };
  const maxTokens = body.max_tokens;
  if (typeof maxTokens !== "number" || !Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_OUTPUT_TOKENS)
    return { refused: `max_tokens must be 1-${MAX_OUTPUT_TOKENS}` };
  if (body.stream !== undefined && typeof body.stream !== "boolean") return { refused: "stream must be a boolean" };
  if (isRecord(body.thinking) && typeof body.thinking.budget_tokens === "number" && body.thinking.budget_tokens > maxTokens)
    return { refused: "thinking budget exceeds max_tokens" };
  if (body.tools !== undefined && (!Array.isArray(body.tools) || !body.tools.every(t => isRecord(t)
    && typeof t.name === "string" && (t.type === undefined || t.type === "custom") && Object.keys(t).every(k => TOOL_KEYS.has(k)))))
    return { refused: "Only client tools (name, description, input_schema) are supported" };
  if (body.system !== undefined && typeof body.system !== "string"
    && !(Array.isArray(body.system) && body.system.every(b => isRecord(b) && b.type === "text")))
    return { refused: "system must be text" };
  const media: Media = { pictures: 0, pdf: false, base64Bytes: 0, ok: true };
  for (const message of body.messages) {
    if (!isRecord(message) || (message.role !== "user" && message.role !== "assistant")) return { refused: "Invalid message" };
    if (Array.isArray(message.content)) for (const b of message.content) block(b, media);
    else if (typeof message.content !== "string") return { refused: "Invalid message content" };
  }
  if (!media.ok) return { refused: "Unsupported content: pictures and PDFs must be inline base64 (PNG, JPEG, GIF, WebP or PDF)" };
  const outgoing: Record<string, unknown> = {};
  for (const key of TOP_LEVEL) if (body[key] !== undefined) outgoing[key] = body[key];
  // Attribution without an email; OpenRouter's abuse/usage identifier.
  outgoing.metadata = { user_id: `hsd:${userId}` };
  let wire: string;
  try { wire = JSON.stringify(outgoing); } catch { return { refused: "Request could not be serialized" }; }
  const textTokens = Buffer.byteLength(wire) - media.base64Bytes;
  let inputTokens = textTokens + media.pictures * IMAGE_TOKENS + FORMAT_OVERHEAD_TOKENS;
  if (media.pdf) inputTokens = Math.max(inputTokens, MODEL_INPUT_WINDOW);
  const reservationMicrousd = Math.ceil(inputTokens * price.input + maxTokens * price.output);
  if (!Number.isSafeInteger(reservationMicrousd) || reservationMicrousd > 2_000_000_000) return { refused: "Request too large to reserve" };
  return { wire, model: body.model, reservationMicrousd, stream: body.stream === true, pdf: media.pdf };
}
