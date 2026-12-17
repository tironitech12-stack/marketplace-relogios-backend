# Asaas em produção

O checkout usa a fatura hospedada do Asaas para Pix, cartão e boleto. O cartão nunca passa pelo backend do DialHarbor. Uma compra com várias lojas gera uma cobrança única; os pedidos de cada loja ficam ligados à mesma sessão de pagamento.

## Credenciais

No Render, serviço `marketplace-relogios-backend`, configure:

- `ASAAS_API_KEY`: chave da **conta de produção** do Asaas com `CUSTOMER:WRITE`, `PAYMENT:WRITE`, `PAYMENT:READ`. Para o script de cadastro do webhook, também `WEBHOOK:READ` e `WEBHOOK:WRITE`.
- `ASAAS_WEBHOOK_TOKEN`: segredo aleatório de 32 a 255 caracteres, diferente da chave API. O mesmo valor deve ser cadastrado no webhook do Asaas.

Não coloque nenhuma dessas chaves no frontend, Git ou chat. O checkout só fica disponível quando as duas variáveis estiverem presentes no Render. O dinheiro entra na conta Asaas do marketplace; o repasse ao vendedor continua manual depois da entrega e do prazo de retenção.

## Webhook

No Asaas de produção, em **Menu do usuário → Integrações → Webhooks → Criar webhook**, preencha:

- Nome: `DialHarbor pagamentos`
- URL: `https://marketplace-relogios-backend.onrender.com/payments/webhooks/asaas`
- API: versão 3
- Token de autenticação: exatamente o valor de `ASAAS_WEBHOOK_TOKEN` do Render
- Envio: sequencial
- Eventos: `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`
- E-mail: endereço da empresa que recebe alertas de entrega
- Ativo: sim

Como alternativa, depois de configurar as variáveis **localmente** e `ASAAS_WEBHOOK_EMAIL`, execute `npm run asaas:webhook:setup`. O script consulta webhooks existentes pela URL e não cria um duplicado. Se já existir, confira token e eventos manualmente, pois o Asaas não exibe o token antigo.

O endpoint valida `asaas-access-token`, consulta a cobrança diretamente no Asaas e confere identificador, valor, forma de pagamento e referência da compra antes de marcar os pedidos como pagos. Reenvios do mesmo evento não alteram novamente pedidos já pagos. O retorno do navegador à loja não é considerado confirmação de pagamento.

## Conferência de ativação

1. `GET https://marketplace-relogios-backend.onrender.com/payments/capabilities` deve retornar `enabled: true` depois de configurar o Render.
2. Faça uma compra real de valor baixo autorizada pela empresa, confira a fatura Asaas, o webhook nos logs do Asaas e os pedidos como `PAID` no painel.
3. Confira a conciliação dos valores no Asaas e o procedimento de repasse manual. Se uma tentativa falhar após o envio ao Asaas, ela fica marcada para revisão; não faça uma cobrança duplicada sem verificar a primeira.

Sem as credenciais de produção, é possível publicar o código, mas o checkout permanecerá desativado.
