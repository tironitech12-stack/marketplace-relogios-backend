# Backend do marketplace de relógios (AUREL) — design

## Intenção
Backend para o marketplace de relógios já esboçado no frontend (React/Vite). Funciona como o Mercado Livre: vendedores montam a loja e anunciam; clientes compram; a plataforma cobra uma porcentagem de cada venda. Os donos (admin) acompanham e moderam todo o fluxo.

## Objetivos
- Três perfis: cliente, vendedor, admin, cada um com sua área.
- Cadastro com escolha Cliente ou Vendedor. Vendedor só vende depois de aprovado pelo admin (conferir que o nicho é relógios e acessórios).
- Anúncios de vendedores também passam por aprovação do admin.
- Catálogo, sacola, pedidos e pagamentos reais, com preço, estoque e frete sempre validados no backend.
- Pagamento intermediado pela plataforma, com comissão por venda e repasse ao vendedor.
- Painel do vendedor: anúncios, estoque, pedidos, faturamento. Painel admin: aprovações, usuários, pedidos, comissões, métricas.

## Não objetivos (agora)
- Microsserviços, app mobile, chat comprador-vendedor, avaliações, programa de afiliados.

## Antiobjetivos
- Vendedor publicando produto fora do nicho sem passar por revisão.
- Cliente conseguir alterar preço/estoque pelo frontend.

## Restrições
- Node.js + TypeScript + NestJS; Postgres no Supabase.
- Frontend existente consome a API; endpoints de catálogo devem espelhar `src/data.ts` (relógios com categoria/coleção/detalhes; pulseiras com material/larguras).
- Repositório novo: github.com/tironitech12-stack/marketplace-relogios-backend.

## Abordagens consideradas
1. **Monólito modular NestJS (escolhida):** um só serviço com módulos isolados; simples de rodar e evoluir, separável depois.
2. Microsserviços como sugere o README do frontend: mais peças e deploy para um time pequeno, sem ganho agora.
3. Supabase puro (RLS + edge functions): rápido no início, mas regras de pedido, comissão e aprovação ficam espalhadas.

## Decisões
- Módulos: auth, users, sellers, catalog, cart, orders, payments, admin.
- ORM Prisma sobre o Postgres do Supabase; autenticação JWT própria com papéis CUSTOMER, SELLER, ADMIN.
- Vendedor: status PENDING → APPROVED/REJECTED (com motivo). Anúncio: DRAFT → PENDING_REVIEW → ACTIVE/REJECTED.
- Pedido: AWAITING_PAYMENT → PAID → PREPARING → SHIPPED → DELIVERED, mais CANCELLED e RETURN. Pedido com itens de vários vendedores é dividido em sub-pedidos por vendedor.
- Dinheiro: cliente paga pela plataforma; comissão percentual configurável (padrão e por categoria) retida em cada venda; repasse ao vendedor após entrega.

## Minhas escolhas (confirme ou corrija)
- Recebimento: Asaas (Pix, boleto e cartão) com split de pagamento. Cada vendedor aprovado ganha uma subconta/carteira no Asaas e a comissão da plataforma fica retida no split (decisão do usuário). Checkout fica desligado até essa parte estar pronta.
- Comissão inicial: 12%, configurável pelo admin.
- Frete: valor informado pelo vendedor por anúncio no início, sem integração com transportadora.
- Documentos do vendedor: CPF/CNPJ e descrição da loja, conferência manual pelo admin.
- Primeiro admin criado por seed.

## Fica para quem constrói
Esquema detalhado do banco, formato dos erros, paginação e filtros, testes, deploy e variáveis de ambiente.
