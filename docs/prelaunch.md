# Pré-lançamento DialHarbor

## Verificações automáticas

Execute `powershell -File scripts/prelaunch-check.ps1` após cada deploy. O script consulta apenas rotas públicas e verifica que a rota administrativa exige autenticação; não cria pedidos, cobranças ou registros.

Antes da abertura, execute também `npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, `npm run build` e `npx prisma migrate status`. Compile o frontend com `npm run build` na pasta correspondente.

## Pendências para liberar vendas ao público

- **Compra real controlada:** quando houver orçamento, concluir uma compra com valor permitido pelo Asaas e conferir pedido, cobrança, webhook, status do comprador/vendedor/admin, envio, rastreio, entrega e conciliação. A homologação no sandbox já cobriu a lógica, mas não comprova a configuração da conta de produção de ponta a ponta. Não criar pedidos falsos na produção.
- **Atendimento:** definir canal e horário de suporte da empresa e substituir “Atendimento em breve” no rodapé. As ocorrências dentro de pedidos funcionam, mas compradores antes de uma compra ainda precisam de um contato claro.
- **E-mails:** definir o domínio/remetente da empresa; configurar `RESEND_API_KEY`, `EMAIL_FROM` e `EMAIL_NOTIFICATIONS_START_AT` no Render e enviar um teste real. Até lá, acompanhar pedidos e ocorrências pelos painéis.
- **Dependências:** revisar os quatro alertas altos atualmente reportados por `npm audit --omit=dev`, concentrados na árvore do Prisma. O `npm audit` sugere uma atualização principal do Prisma; tratá-la em uma mudança isolada com testes e migrações verificados.
- **Operação:** documentar responsáveis por aprovação de vendedores/anúncios, ocorrências, devoluções, estornos e repasses. Fazer uma última revisão das políticas comerciais e do conteúdo público antes de abrir a divulgação.

## Evidência de 23/12/2026

API e Vercel responderam 200 em health, catálogo, checkout e capacidades de pagamento; o proxy `/api` funcionou e o painel administrativo exigiu autenticação. As migrações estavam aplicadas. Os testes de API e builds passaram na entrega anterior.
