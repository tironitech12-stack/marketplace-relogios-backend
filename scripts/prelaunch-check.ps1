param(
  [string]$ApiUrl = 'https://marketplace-relogios-backend.onrender.com',
  [string]$SiteUrl = 'https://marketplace-relogios12.vercel.app'
)

$ErrorActionPreference = 'Stop'
$failed = 0

function Check($label, $url, $validate) {
  try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 90 -Headers @{ 'Cache-Control' = 'no-cache' }
    if ($response.StatusCode -ne 200 -or -not (& $validate $response)) { throw 'Resposta inesperada' }
    Write-Host "OK   $label"
  } catch {
    $script:failed++
    Write-Host "FALHA ${label}: $($_.Exception.Message)"
  }
}

Check 'API saudavel' "$ApiUrl/health" { param($r) ($r.Content | ConvertFrom-Json).status -eq 'ok' }
Check 'Proxy da Vercel alcanca a API' "$SiteUrl/api/health" { param($r) ($r.Content | ConvertFrom-Json).status -eq 'ok' }
Check 'Vitrine publica responde' "$SiteUrl/" { param($r) $r.Content -match '<html' }
Check 'Checkout responde' "$SiteUrl/checkout" { param($r) $r.Content -match '<html' }
Check 'Catalogo publico responde' "$SiteUrl/api/listings" { param($r) $null -ne ($r.Content | ConvertFrom-Json) }
Check 'Pagamento configurado' "$SiteUrl/api/payments/capabilities" { param($r) $data = $r.Content | ConvertFrom-Json; $data.enabled -eq $true -and 'PIX' -in $data.methods -and 'CREDIT_CARD' -in $data.methods }

try {
  $response = Invoke-WebRequest -UseBasicParsing -Uri "$ApiUrl/admin/delivery-issues" -TimeoutSec 90
  $failed++
  Write-Host "FALHA Rota administrativa: HTTP $($response.StatusCode)"
} catch {
  if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) {
    Write-Host 'OK   Rota administrativa exige autenticacao'
  } else {
    $failed++
    Write-Host "FALHA Rota administrativa: $($_.Exception.Message)"
  }
}

if ($failed) { Write-Host "$failed verificacoes falharam."; exit 1 }
Write-Host 'Verificacoes publicas concluidas. Este script nao cria pedidos nem cobrancas.'
