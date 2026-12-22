param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('db', 'setup', 'api', 'api-sandbox', 'web', 'paid')]
  [string]$Action,
  [string]$OrderId,
  [string]$FrontendPath
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $FrontendPath) { $FrontendPath = Join-Path $PSScriptRoot '..\..\MarketPlace-relógios-frontend' }
$data = Join-Path $repo '.local-homologacao\postgres'
$pg = 'C:\Program Files\PostgreSQL\17\bin'
if (-not (Test-Path (Join-Path $pg 'postgres.exe'))) { throw 'PostgreSQL 17 não encontrado. Ajuste o caminho no script.' }

if ($Action -eq 'db') {
  if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
    New-Item -ItemType Directory -Force (Split-Path $data) | Out-Null
    & (Join-Path $pg 'initdb.exe') -D $data -U demo --auth-local=trust --auth-host=trust --encoding=UTF8 --no-instructions
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar o PostgreSQL local.' }
  }
  Write-Host 'Banco de homologação local em 127.0.0.1:55432. Deixe esta janela aberta.'
  & (Join-Path $pg 'postgres.exe') -D $data -h 127.0.0.1 -p 55432
  exit $LASTEXITCODE
}

$env:DATABASE_URL = 'postgresql://demo@127.0.0.1:55432/dialharbor_homologacao'
$env:DIRECT_URL = $env:DATABASE_URL
$env:JWT_SECRET = 'segredo-apenas-para-homologacao-local-2026'
$env:ASAAS_API_KEY = ''
$env:ASAAS_WEBHOOK_TOKEN = ''
$env:ASAAS_ENVIRONMENT = 'sandbox'
$env:APP_PUBLIC_URL = 'http://127.0.0.1:5174'
$env:SUPABASE_URL = ''
$env:SUPABASE_SERVICE_ROLE_KEY = ''
$env:CORS_ORIGINS = 'http://127.0.0.1:5174'
$env:PORT = '3100'

if ($Action -eq 'setup') {
  $exists = & (Join-Path $pg 'psql.exe') -h 127.0.0.1 -p 55432 -U demo -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'dialharbor_homologacao'"
  if ($LASTEXITCODE -ne 0) { throw 'Banco local não está ativo. Execute primeiro: .\scripts\homologacao.ps1 db' }
  if (-not $exists) {
    & (Join-Path $pg 'createdb.exe') -h 127.0.0.1 -p 55432 -U demo dialharbor_homologacao
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar o banco de homologação.' }
  }
  Push-Location $repo
  try {
    & npx prisma migrate deploy
    if ($LASTEXITCODE -ne 0) { throw 'Falha nas migrations.' }
    & npx ts-node prisma/seed-homologacao.ts
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar dados de demonstração.' }
  } finally { Pop-Location }
  exit 0
}

if ($Action -eq 'api') {
  $env:ASAAS_ENVIRONMENT = 'production'
  Push-Location $repo
  try { & npm run start:dev } finally { Pop-Location }
  exit $LASTEXITCODE
}

if ($Action -eq 'api-sandbox') {
  $secretFile = Join-Path $repo '.local-homologacao\asaas-sandbox.env'
  if (-not (Test-Path $secretFile)) { throw "Crie $secretFile com ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN do sandbox." }
  $secrets = @{}
  foreach ($line in Get-Content -LiteralPath $secretFile) {
    if ($line -match '^\s*(ASAAS_API_KEY|ASAAS_WEBHOOK_TOKEN)\s*=\s*(.*?)\s*$') { $secrets[$Matches[1]] = $Matches[2].Trim('"', "'") }
  }
  if (-not $secrets.ASAAS_API_KEY -or -not $secrets.ASAAS_API_KEY.StartsWith('$aact_hmlg_') -or -not $secrets.ASAAS_WEBHOOK_TOKEN) {
    throw 'Configure uma chave nova do sandbox e um token de webhook no arquivo local. Não use a chave de produção.'
  }
  $env:ASAAS_API_KEY = $secrets.ASAAS_API_KEY
  $env:ASAAS_WEBHOOK_TOKEN = $secrets.ASAAS_WEBHOOK_TOKEN
  Push-Location $repo
  try { & npm run start:dev } finally { Pop-Location }
  exit $LASTEXITCODE
}

if ($Action -eq 'paid') {
  if (-not $OrderId) { throw 'Informe -OrderId com o UUID do pedido local.' }
  Push-Location $repo
  try { & npx ts-node prisma/confirmar-pagamento-homologacao.ts $OrderId } finally { Pop-Location }
  exit $LASTEXITCODE
}

if (-not (Test-Path (Join-Path $FrontendPath 'vite.config.ts'))) { throw "Frontend não encontrado em $FrontendPath" }
$env:VITE_PROXY_TARGET = 'http://127.0.0.1:3100'
Push-Location $FrontendPath
try { & npm run dev -- --host 127.0.0.1 --port 5174 --strictPort } finally { Pop-Location }
exit $LASTEXITCODE
