import 'dotenv/config';

const apiKey = process.env.ASAAS_API_KEY?.trim();
const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
const email = process.env.ASAAS_WEBHOOK_EMAIL?.trim();
const environment = process.env.ASAAS_ENVIRONMENT?.trim() || 'production';
const baseUrl = environment === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
const url = process.env.ASAAS_WEBHOOK_URL?.trim() || 'https://marketplace-relogios-backend.onrender.com/payments/webhooks/asaas';
const events = [
  'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE',
  'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED',
  'CHECKOUT_PAID', 'CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED',
];

if (!['sandbox', 'production'].includes(environment) ||
    (environment === 'sandbox' && (!apiKey?.startsWith('$aact_hmlg_') || !process.env.ASAAS_WEBHOOK_URL ||
      !/^https:\/\/[^/]+\/payments\/webhooks\/asaas$/.test(url) || url.includes('onrender.com')))) {
  throw new Error('Sandbox exige chave de testes e ASAAS_WEBHOOK_URL HTTPS temporária, fora do Render.');
}

if (!apiKey || !token || token.length < 32 || token.length > 255 || /\s/.test(token) || !email) {
  throw new Error('Configure ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres) e ASAAS_WEBHOOK_EMAIL no ambiente local antes de executar.');
}

async function request(path: string, method = 'GET', body?: object) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { access_token: apiKey!, 'Content-Type': 'application/json', 'User-Agent': 'DialHarbor/1.0' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json() as { data?: { id: string; url: string }[]; id?: string; events?: string[]; errors?: unknown };
  if (!response.ok) throw new Error(`Asaas respondeu ${response.status}; confira as permissões WEBHOOK:READ/WRITE e o cadastro da conta.`);
  return data;
}

async function main() {
  const existing = await request('/webhooks?limit=100');
  const found = existing.data?.find(item => item.url === url);
  if (found) {
    const current = await request(`/webhooks/${encodeURIComponent(found.id)}`);
    const missing = events.filter(event => !current.events?.includes(event));
    if (missing.length) {
      await request(`/webhooks/${encodeURIComponent(found.id)}`, 'PUT', {
        events: [...new Set([...(current.events ?? []), ...events])],
      });
      console.log(`Webhook atualizado: ${missing.join(', ')}.`);
    } else {
      console.log('Webhook já contém todos os eventos necessários.');
    }
    console.log('Confira manualmente se o authToken é o mesmo configurado na API.');
    return;
  }
  const created = await request('/webhooks', 'POST', {
    name: 'DialHarbor pagamentos', url, email, enabled: true, interrupted: false,
    apiVersion: 3, authToken: token, sendType: 'SEQUENTIALLY',
    events,
  });
  console.log(`Webhook criado no Asaas: ${created.id || 'ID não retornado'}. O token deve ser o mesmo no Render.`);
}

void main();
