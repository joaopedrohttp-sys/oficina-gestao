// Chamada LLM: prioriza AI_GATEWAY_API_KEY (Vercel AI Gateway), senão AI_API_KEY (xAI/OpenAI-compatible).
const URL_GATEWAY = 'https://ai-gateway.vercel.sh/v1/chat/completions';

export function modeloPadrao() {
  return process.env.AI_MODEL || process.env.AI_GATEWAY_MODEL || 'grok-2-latest';
}

function resolverEndpoint() {
  const gateway = process.env.AI_GATEWAY_API_KEY?.trim();
  if (gateway) {
    return {
      key: gateway,
      url: URL_GATEWAY,
      model: process.env.AI_MODEL || 'google/gemini-2.5-flash-lite',
    };
  }
  const key = process.env.AI_API_KEY?.trim();
  if (!key) return null;
  const provider = (process.env.AI_PROVIDER || 'grok').toLowerCase();
  const base = (
    process.env.AI_BASE_URL?.trim() ||
    (provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.x.ai/v1')
  ).replace(/\/$/, '');
  const model =
    process.env.AI_MODEL?.trim() ||
    (provider === 'openai' ? 'gpt-4o-mini' : 'grok-2-latest');
  return { key, url: `${base}/chat/completions`, model };
}

export async function perguntar(system: string, user: string) {
  const cfg = resolverEndpoint();
  if (!cfg) {
    throw new Error(
      'Chave da IA não configurada. Defina AI_API_KEY (xAI) ou AI_GATEWAY_API_KEY na Vercel.'
    );
  }
  const r = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: 900,
      temperature: 0.6,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) {
    throw new Error(`A IA não respondeu (erro ${r.status}). Tente de novo em instantes.`);
  }
  const j: any = await r.json();
  const texto = String(j.choices?.[0]?.message?.content ?? '').trim();
  if (!texto) throw new Error('A IA devolveu uma resposta vazia. Tente de novo.');
  return {
    texto,
    tin: (j.usage?.prompt_tokens as number) ?? null,
    tout: (j.usage?.completion_tokens as number) ?? null,
    modelo: cfg.model,
  };
}

export const MODELO = modeloPadrao();
