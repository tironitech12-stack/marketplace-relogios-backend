import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FinanceService } from './finance.service';

type OrderRow = Awaited<ReturnType<FinanceService['adminList']>>[number];
type Entry = { id?: string; type?: string; value?: number; paymentId?: string | null };
type Page = { data?: Entry[]; hasMore?: boolean };

const RECEIPTS = new Set(['PAYMENT_RECEIVED', 'PAYMENT_REFUND_CANCELLED', 'CHARGEBACK_REVERSAL']);
const REVERSALS = new Set(['PAYMENT_REVERSAL', 'CHARGEBACK']);
const FEES = new Set(['PAYMENT_FEE', 'PAYMENT_MESSAGING_NOTIFICATION_FEE', 'PAYMENT_SMS_NOTIFICATION_FEE', 'PHONE_CALL_NOTIFICATION_FEE', 'PAYMENT_DUNNING_REQUEST_FEE', 'PAYMENT_DUNNING_RECEIVED_FEE', 'PAYMENT_DUNNING_RECEIVED_IN_CASH_FEE', 'PAYMENT_DUNNING_CANCELLATION_FEE']);
const FEE_REVERSALS = new Set(['PAYMENT_FEE_REVERSAL', 'CHARGED_FEE_REFUND', 'FREE_PAYMENT_USE']);

function cents(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.abs(value) * 100) : null;
}

function allocate(total: number, orders: OrderRow[]): Map<string, number> {
  const result = new Map<string, number>();
  const sum = orders.reduce((n, order) => n + order.totalCents, 0);
  let remaining = total;
  orders.forEach((order, index) => {
    const share = index === orders.length - 1 ? remaining : Math.trunc(total * order.totalCents / sum);
    result.set(order.orderId, share);
    remaining -= share;
  });
  return result;
}

@Injectable()
export class StatementReconciliationService {
  constructor(private readonly finance: FinanceService, private readonly config: ConfigService) {}

  async accessStatus() {
    const key = this.config.get<string>('ASAAS_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('Asaas não configurado para consultar o extrato');
    const environment = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox' ? 'sandbox' : 'production';
    const base = environment === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
    let response: Response;
    try {
      response = await fetch(`${base}/financialTransactions?limit=1&offset=0`, { headers: { access_token: key, 'User-Agent': 'DialHarbor/1.0' }, signal: AbortSignal.timeout(10_000) });
    } catch { throw new ServiceUnavailableException('Não foi possível consultar o extrato do Asaas agora'); }
    if (!response.ok) throw new BadGatewayException(response.status === 401 || response.status === 403 ? 'Chave Asaas sem permissão FINANCIAL_TRANSACTION:READ para consultar o extrato' : `Asaas não retornou o extrato (${response.status})`);
    return { accessible: true, environment, checkedAt: new Date().toISOString() };
  }

  private async entries(startDate: string): Promise<Entry[]> {
    const key = this.config.get<string>('ASAAS_API_KEY')?.trim();
    if (!key) throw new ServiceUnavailableException('Asaas não configurado para consultar o extrato');
    const base = this.config.get<string>('ASAAS_ENVIRONMENT') === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
    const rows: Entry[] = [];
    const seen = new Set<string>();
    for (let offset = 0; offset < 10000; offset += 100) {
      let response: Response;
      try {
        const query = new URLSearchParams({ startDate, finishDate: new Date().toISOString().slice(0, 10), offset: String(offset), limit: '100', order: 'asc' });
        response = await fetch(`${base}/financialTransactions?${query}`, { headers: { access_token: key, 'User-Agent': 'DialHarbor/1.0' }, signal: AbortSignal.timeout(15_000) });
      } catch { throw new ServiceUnavailableException('Não foi possível consultar o extrato do Asaas agora'); }
      if (!response.ok) throw new BadGatewayException(response.status === 401 || response.status === 403 ? 'Chave Asaas sem permissão FINANCIAL_TRANSACTION:READ para consultar o extrato' : `Asaas não retornou o extrato (${response.status})`);
      let page: Page;
      try { page = await response.json() as Page; } catch { throw new BadGatewayException('Resposta inválida do extrato Asaas'); }
      if (!Array.isArray(page.data) || typeof page.hasMore !== 'boolean') throw new BadGatewayException('Resposta incompleta do extrato Asaas');
      for (const row of page.data) {
        if (!row.id) throw new BadGatewayException('Lançamento do extrato sem identificador');
        if (!seen.has(row.id)) { seen.add(row.id); rows.push(row); }
      }
      if (!page.hasMore) return rows;
      if (page.data.length === 0) throw new BadGatewayException('Paginação inconsistente do extrato Asaas');
    }
    throw new BadGatewayException('Extrato Asaas excedeu o limite de consulta; reduza o período antes de conciliar');
  }

  async adminReport() {
    const orders = await this.finance.adminList();
    const linked = orders.filter(order => order.asaasPaymentId && order.paymentCreatedAt);
    const checkedAt = new Date().toISOString();
    if (!linked.length) return { checkedAt, from: null, summary: { receivedCents: 0, feeCents: 0, payoutCents: 0, resultCents: 0, complete: true }, orders: [] };
    const from = linked.reduce((earliest, order) => order.paymentCreatedAt! < earliest ? order.paymentCreatedAt! : earliest, linked[0].paymentCreatedAt!).toISOString().slice(0, 10);
    const entries = await this.entries(from);
    const byPayment = new Map<string, Entry[]>();
    const unlinkedPaymentEntries = entries.filter(entry => !entry.paymentId && (entry.type?.startsWith('PAYMENT_') || entry.type === 'CHARGEBACK' || entry.type === 'CHARGEBACK_REVERSAL')).length;
    for (const entry of entries) if (entry.paymentId) byPayment.set(entry.paymentId, [...(byPayment.get(entry.paymentId) || []), entry]);
    const groups = new Map<string, OrderRow[]>();
    for (const order of linked) groups.set(order.asaasPaymentId!, [...(groups.get(order.asaasPaymentId!) || []), order]);
    const values = new Map<string, { receivedCents: number; feeCents: number; issue: string | null }>();
    for (const [paymentId, group] of groups) {
      let grossReceived = 0; let reversed = 0; let fees = 0; let issue: string | null = null; let receiptFound = false;
      for (const entry of byPayment.get(paymentId) || []) {
        const value = cents(entry.value);
        if (value === null || !entry.type) { issue = 'Lançamento com valor ou tipo inválido'; continue; }
        if (RECEIPTS.has(entry.type)) { grossReceived += value; if (entry.type === 'PAYMENT_RECEIVED') receiptFound = true; }
        else if (REVERSALS.has(entry.type)) reversed += value;
        else if (FEES.has(entry.type)) fees += value;
        else if (FEE_REVERSALS.has(entry.type)) fees -= value;
        else issue = `Lançamento ${entry.type} exige revisão`;
      }
      if (!receiptFound) issue ??= 'Recebimento ainda não localizado no extrato';
      if (group.some(order => order.paymentSessionId !== group[0].paymentSessionId)) issue = 'Cobrança vinculada a sessões diferentes';
      if (group.reduce((n, order) => n + order.totalCents, 0) !== group[0].paymentAmountCents) issue = 'Total dos pedidos não confere com a cobrança';
      const recordedRefunds = group.reduce((n, order) => n + (order.returnStatus === 'REFUNDED' ? order.refundAmountCents ?? 0 : 0), 0);
      if (group.some(order => order.returnStatus === 'REFUNDED' && order.refundAmountCents === null)) issue = 'Estorno antigo sem valor auditado no Asaas';
      if (reversed !== recordedRefunds) issue = 'Estorno do extrato não confere com as devoluções registradas';
      if (group.some(order => order.returnStatus && !['REJECTED', 'REFUNDED'].includes(order.returnStatus))) issue ??= 'Devolução ainda em andamento';
      const receivedShares = allocate(grossReceived, group);
      const feeShares = allocate(fees, group);
      const unallocatedReversal = reversed !== recordedRefunds;
      const reversalShares = unallocatedReversal ? allocate(reversed, group) : new Map(group.map(order => [order.orderId, order.returnStatus === 'REFUNDED' ? order.refundAmountCents ?? 0 : 0]));
      for (const order of group) values.set(order.orderId, { receivedCents: receivedShares.get(order.orderId)! - (reversalShares.get(order.orderId) ?? 0), feeCents: feeShares.get(order.orderId)!, issue });
    }
    const result = orders.map(order => {
      const value = values.get(order.orderId);
      const payoutCents = order.payout?.amountCents || 0;
      const issue = value?.issue || (!order.asaasPaymentId ? 'Pedido sem cobrança Asaas vinculada' : null);
      return { orderId: order.orderId, storeName: order.storeName, asaasPaymentId: order.asaasPaymentId, receivedCents: value?.receivedCents || 0, feeCents: value?.feeCents || 0, payoutCents, resultCents: (value?.receivedCents || 0) - (value?.feeCents || 0) - payoutCents, issue };
    });
    return { checkedAt, from, unlinkedPaymentEntries, summary: { receivedCents: result.reduce((n, row) => n + row.receivedCents, 0), feeCents: result.reduce((n, row) => n + row.feeCents, 0), payoutCents: result.reduce((n, row) => n + row.payoutCents, 0), resultCents: result.reduce((n, row) => n + row.resultCents, 0), complete: !unlinkedPaymentEntries && result.every(row => !row.issue) }, orders: result };
  }
}
