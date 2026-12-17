import 'dotenv/config';

const apiKey = process.env.ASAAS_API_KEY?.trim();
const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
const email = process.env.ASAAS_WEBHOOK_EMAIL?.trim();
const url = 'https://marketplace-relogios-backend.onrender.com/payments/webhooks/asaas';

if (!apiKey || !token || token.length < 32 || token.length > 255 || /\s/.test(token) || !email) {
  throw new Error('Configure ASAAS_API_KEY, ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres) e ASAAS_WEBHOOK_EMAIL no ambiente local antes de executar.');
}

async function request(path: string, method = 'GET', body?: object) {
  const response = await fetch(`https://api.asaas.com/v3${path}`, {
    method,
    headers: { access_token: apiKey!, 'Content-Type': 'application/json', 'User-Agent': 'DialHarbor/1.0' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json() as { data?: { id: string; url: string }[]; id?: string; errors?: unknown };
  if (!response.ok) throw new Error(`Asaas respondeu ${response.status}; confira as permissões WEBHOOK:READ/WRITE e o cadastro da conta.`);
  return data;
}

async function main() {
  const existing = await request('/webhooks?limit=100');
  if (existing.data?.some(item => item.url === url)) {
    console.log('Webhook já existe nesta conta. Confira manualmente se o authToken e os eventos são os mesmos configurados no Render.');
    return;
  }
  const created = await request('/webhooks', 'POST', {
    name: 'DialHarbor pagamentos', url, email, enabled: true, interrupted: false,
    apiVersion: 3, authToken: token, sendType: 'SEQUENTIALLY',
    events: ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED'],
  });
  console.log(`Webhook criado no Asaas: ${created.id || 'ID não retornado'}. O token deve ser o mesmo no Render.`);
}

void main();
