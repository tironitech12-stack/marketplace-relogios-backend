# Homologação local de pedidos

Este ambiente usa PostgreSQL somente em `127.0.0.1:55432`, API em `127.0.0.1:3100` e frontend em `127.0.0.1:5174`. Asaas e Supabase Storage ficam desativados. Nenhum pedido de demonstração é criado no banco de produção.

Abra quatro terminais PowerShell na pasta do backend:

1. `./scripts/homologacao.ps1 db` — inicia o banco; mantenha o terminal aberto.
2. `./scripts/homologacao.ps1 setup` — aplica as migrations e cria as contas e seis pedidos fictícios. Pode ser repetido sem reiniciar os cenários já usados.
3. `./scripts/homologacao.ps1 api` — inicia a API local.
4. `./scripts/homologacao.ps1 web` — inicia o frontend local.

Abra [a homologação local](http://127.0.0.1:5174/) no navegador. Todos os usuários abaixo usam a senha **`DemoLocal!2026`**:

| Papel | E-mail | Caminho |
| --- | --- | --- |
| Comprador | `comprador.demo@dialharbor.local` | `/pedidos` |
| Vendedor | `vendedor.demo@dialharbor.local` | `/vendedor` |
| Admin | `admin.demo@dialharbor.local` | `/admin` |

Há pedidos fictícios aguardando pagamento, pagos, enviados, entregues e com devolução solicitada. O pedido pago permite registrar o envio no painel do vendedor; o pedido enviado permite corrigir o rastreio e confirmar o recebimento no painel do comprador; o pedido entregue permite solicitar devolução; a solicitação já criada permite testar a análise do admin. **Não registre um estorno real no Asaas**: a referência de estorno nesta homologação deve ser fictícia.

Para avançar um pedido local que aguarda pagamento, execute no backend `./scripts/homologacao.ps1 paid -OrderId <UUID do pedido>`. Isso altera apenas o banco de homologação, sem criar cobrança. Um pedido disponível para este teste é `40000000-0000-4000-8000-000000000006`.

O seed de homologação recusa qualquer `DATABASE_URL` que não seja exatamente o banco local na porta 55432. O diretório `.local-homologacao/` não entra no Git. Ao terminar, feche os terminais de API, frontend e banco.

## Sandbox do Asaas, sem dinheiro real

O [sandbox oficial do Asaas](https://docs.asaas.com/docs/sandbox) exige uma conta e chave próprias, separadas da produção. Depois de criar a conta em [sandbox.asaas.com](https://sandbox.asaas.com/), gere uma chave nova de API na área **Integrações → Chaves de API**. O arquivo ignorado pelo Git `.local-homologacao/asaas-sandbox.env` já foi criado neste computador com um token de webhook aleatório. Preencha apenas `ASAAS_API_KEY=` com a chave nova, sem enviá-la no chat:

```text
ASAAS_API_KEY=$aact_hmlg_SUA_CHAVE_DO_SANDBOX
ASAAS_WEBHOOK_TOKEN=TOKEN_JA_GERADO_NO_ARQUIVO_LOCAL
```

O token de webhook precisa ser igual ao configurado no webhook do **sandbox**, nunca ao da produção. Execute `./scripts/homologacao.ps1 api-sandbox` no lugar de `api`; os outros três terminais continuam iguais. A API usa `https://api-sandbox.asaas.com/v3` e continua presa ao banco local. Se a chave não for de sandbox, ela recusa iniciar.

Para receber webhooks reais do Asaas no computador, será necessário um endereço HTTPS temporário apontando para `http://127.0.0.1:3100/payments/webhooks/asaas`, cadastrado **somente na conta sandbox**. Sem esse endereço, é possível testar a criação da cobrança, mas a confirmação automática do pedido por webhook fica pendente. Não use o endereço de webhook do Render de produção para testes.

Em 18/12/2026, a conexão de leitura com o sandbox respondeu 200. Um Pix fictício foi criado e confirmado pelo endpoint exclusivo de testes do Asaas; o evento `PAYMENT_CONFIRMED` foi entregue manualmente ao webhook local, e o pedido apareceu como `PAID` para comprador, vendedor e admin. A repetição do evento manteve o mesmo estado. O checkout de cartão também foi criado e retornou um link hospedado em `sandbox.asaas.com`; o cartão não foi pago. Esses testes **não validam a entrega automática do webhook pela internet**, que depende do endereço HTTPS temporário acima.
