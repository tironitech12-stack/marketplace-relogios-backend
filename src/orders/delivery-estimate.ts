/** Datas aproximadas em dias úteis, a partir do envio no horário de Brasília. Feriados não são descontados. */
function businessDateAfter(shippedAt: Date, days: number): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(shippedAt);
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  const date = new Date(Date.UTC(value('year'), value('month') - 1, value('day'), 12));
  let added = 0;
  while (added < days) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) added++;
  }
  return date.toISOString().slice(0, 10);
}

export function deliveryEstimate(shippedAt: Date | null, minDays: number | null, maxDays: number | null) {
  if (!shippedAt || !minDays || !maxDays) return null;
  return { from: businessDateAfter(shippedAt, minDays), to: businessDateAfter(shippedAt, maxDays) };
}
