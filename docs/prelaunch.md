# Pré-lançamento DialHarbor

## Verificações automáticas

Execute `powershell -File scripts/prelaunch-check.ps1` após cada deploy. O script consulta apenas rotas públicas e verifica que a rota administrativa exige autenticação; não cria pedidos, cobranças ou registros.

Antes da abertura, execute também `npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, `npm run build` e `npx prisma migrate status`. Compile o frontend com `npm run build` na pasta correspondente.

## Pendências para liberar vendas ao público

- **Compra real controlada:** quando houver orçamento, concluir uma compra com valor permitido pelo Asaas e conferir pedido, cobrança, webhook, status do comprador/vendedor/admin, envio, rastreio, entrega e conciliação. A homologação no sandbox já cobriu a lógica, mas não comprova a configuração da conta de produção de ponta a ponta. Não criar pedidos falsos na produção.
- **Atendimento:** o contato público é `tironitech12@gmail.com`. Definir quem acompanha a caixa e o horário de resposta antes da abertura; as ocorrências dentro de pedidos continuam disponíveis nos painéis.
- **E-mails:** definir o domínio/remetente da empresa; configurar `RESEND_API_KEY`, `EMAIL_FROM` e `EMAIL_NOTIFICATIONS_START_AT` no Render e enviar um teste real. Até lá, acompanhar pedidos e ocorrências pelos painéis.
- **Dependências:** Prisma 7 com adaptador PostgreSQL está em uso; as dependências transitivas com alertas foram corrigidas via `overrides`. Repetir `npm audit --omit=dev` após atualizações do lockfile.
- **Operação:** documentar responsáveis por aprovação de vendedores/anúncios, ocorrências, devoluções, estornos e repasses. Fazer uma última revisão das políticas comerciais e do conteúdo público antes de abrir a divulgação.

## Evidência de 23/12/2026

API e Vercel responderam 200 em health, catálogo, checkout e capacidades de pagamento; o proxy `/api` funcionou e o painel administrativo exigiu autenticação. As migrações estavam aplicadas. Os testes de API e builds passaram na entrega anterior.

Revisão de dependências: 109 testes unitários, 94 testes de rotas, build, `prisma validate` e `prisma migrate status` passaram com os `overrides`; o audit das dependências de produção reportou zero alertas.

Migração para Prisma 7: instalação limpa, 109 testes unitários, 94 testes de rotas, build, `migrate status`, API local e consulta de leitura no Supabase passaram. O audit de produção permaneceu sem alertas.
