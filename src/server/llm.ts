/**
 * Minimal LLM client. Two wire formats cover almost everything:
 *  - "openai":    /chat/completions (OpenAI, Groq, OpenRouter, Ollama, LM Studio, vLLM…)
 *  - "anthropic": /v1/messages
 */
type Provider = "openai" | "anthropic";

function config() {
  const provider: Provider =
    (process.env.LLM_PROVIDER as Provider) ||
    (process.env.ANTHROPIC_API_KEY && !process.env.LLM_API_KEY && !process.env.OPENAI_API_KEY ? "anthropic" : "openai");
  const anthropic = provider === "anthropic";
  return {
    provider,
    apiKey: process.env.LLM_API_KEY || (anthropic ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY) || "",
    baseUrl: (process.env.LLM_BASE_URL || (anthropic ? "https://api.anthropic.com" : "https://api.openai.com/v1")).replace(/\/+$/, ""),
    model: process.env.LLM_MODEL || (anthropic ? "claude-sonnet-5-5" : "gpt-4o-mini"),
  };
}

export function llmConfigured() {
  const c = config();
  return Boolean(c.apiKey || process.env.LLM_BASE_URL);
}

/** Pull the first JSON object out of a model reply (handles ```json fences and chatter). */
export function extractJson<T>(text: string): T {
  const clean = text.replace(/```(?:json)?/gi, "");
  const a = clean.indexOf("{");
  const b = clean.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("The model didn't return JSON.");
  return JSON.parse(clean.slice(a, b + 1)) as T;
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
}

export async function llmJSON<T>(system: string, user: string, maxTokens = 4000): Promise<T> {
  const c = config();
  if (c.provider === "anthropic") {
    const r = await post(
      `${c.baseUrl}/v1/messages`,
      { "x-api-key": c.apiKey, "anthropic-version": "2023-06-01" },
      { model: c.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] },
    );
    if (!r.ok) throw new Error(`LLM request failed — HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = (await r.json()) as { content?: { type: string; text?: string }[] };
    return extractJson<T>((j.content ?? []).map((p) => p.text ?? "").join(""));
  }

  const headers: Record<string, string> = c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {};
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  let r = await post(`${c.baseUrl}/chat/completions`, headers, { model: c.model, messages, response_format: { type: "json_object" } });
  // some OpenAI-compatible servers reject response_format — retry plain
  if (r.status === 400 || r.status === 422) r = await post(`${c.baseUrl}/chat/completions`, headers, { model: c.model, messages });
  if (!r.ok) throw new Error(`LLM request failed — HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
  return extractJson<T>(j.choices?.[0]?.message?.content ?? "");
}
