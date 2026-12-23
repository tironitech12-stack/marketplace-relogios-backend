import { deliveryEstimate } from './delivery-estimate';

describe('previsão da entrega', () => {
  it('conta dias úteis após o envio e atravessa o fim de semana', () => {
    expect(deliveryEstimate(new Date('2026-12-18T16:00:00Z'), 1, 3)).toEqual({ from: '2026-12-21', to: '2026-12-23' });
  });

  it('usa a data de Brasília quando o envio ocorre perto da meia-noite UTC', () => {
    expect(deliveryEstimate(new Date('2026-12-19T01:00:00Z'), 1, 1)).toEqual({ from: '2026-12-21', to: '2026-12-21' });
  });

  it('não inventa previsão para pedidos ainda não enviados ou frete antigo', () => {
    expect(deliveryEstimate(null, 2, 5)).toBeNull();
    expect(deliveryEstimate(new Date(), null, null)).toBeNull();
  });
});
