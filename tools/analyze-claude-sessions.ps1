# ============================================================
# Analyze-ClaudeSessions.ps1
# Analisa tokens, custo e duração das sessões do Claude Code
# ============================================================

param(
    [string]$ProjectPath = "",   # Caminho específico do projeto (opcional)
    [int]$LastDays = 0           # Filtrar últimos N dias (0 = todos)
)

$ClaudeDir = Join-Path $env:USERPROFILE ".claude\projects"

if (-not (Test-Path $ClaudeDir)) {
    Write-Error "Diretório do Claude Code não encontrado: $ClaudeDir"
    exit 1
}

# Coletar todos os arquivos JSONL
if ($ProjectPath -ne "") {
    $Files = Get-ChildItem -Path $ProjectPath -Filter "*.jsonl" -Recurse
} else {
    $Files = Get-ChildItem -Path $ClaudeDir -Filter "*.jsonl" -Recurse
}

Write-Host "`n🔍 Claude Code — Análise de Sessões" -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════════════════" -ForegroundColor DarkGray
Write-Host "  Diretório: $ClaudeDir"
Write-Host "  Arquivos encontrados: $($Files.Count)"
if ($LastDays -gt 0) {
    Write-Host "  Filtro: últimos $LastDays dias"
}
Write-Host ""

$TotalInputTokens       = 0
$TotalOutputTokens      = 0
$TotalCacheReadTokens   = 0
$TotalCacheWriteTokens  = 0
$TotalCostUSD           = 0.0
$FirstTimestamp         = $null
$LastTimestamp          = $null
$TotalMessages          = 0
$Sessions               = @()

$CutoffDate = if ($LastDays -gt 0) { (Get-Date).AddDays(-$LastDays) } else { $null }

foreach ($File in $Files) {
    $SessionInputTokens      = 0
    $SessionOutputTokens     = 0
    $SessionCacheReadTokens  = 0
    $SessionCacheWriteTokens = 0
    $SessionCostUSD          = 0.0
    $SessionFirstTs          = $null
    $SessionLastTs           = $null
    $SessionMessages         = 0

    $Lines = Get-Content $File.FullName -Encoding UTF8 -ErrorAction SilentlyContinue

    foreach ($Line in $Lines) {
        if ([string]::IsNullOrWhiteSpace($Line)) { continue }

        try {
            $Entry = $Line | ConvertFrom-Json -ErrorAction Stop
        } catch { continue }

        # Extrair timestamp
        $Ts = $null
        if ($Entry.PSObject.Properties["timestamp"]) {
            try { $Ts = [datetime]::Parse($Entry.timestamp) } catch {}
        }

        # Filtro por data
        if ($CutoffDate -and $Ts -and $Ts -lt $CutoffDate) { continue }

        # Rastrear janela de tempo
        if ($Ts) {
            if (-not $SessionFirstTs -or $Ts -lt $SessionFirstTs) { $SessionFirstTs = $Ts }
            if (-not $SessionLastTs  -or $Ts -gt $SessionLastTs)  { $SessionLastTs  = $Ts }
        }

        # Custo direto (quando disponível)
        if ($Entry.PSObject.Properties["costUSD"]) {
            $SessionCostUSD += [double]$Entry.costUSD
        }

        # Tokens de uso da mensagem
        $Usage = $null
        if ($Entry.PSObject.Properties["message"] -and
            $Entry.message.PSObject.Properties["usage"]) {
            $Usage = $Entry.message.usage
        }

        if ($Usage) {
            $SessionMessages++
            if ($Usage.PSObject.Properties["input_tokens"])                { $SessionInputTokens      += [int]$Usage.input_tokens }
            if ($Usage.PSObject.Properties["output_tokens"])               { $SessionOutputTokens     += [int]$Usage.output_tokens }
            if ($Usage.PSObject.Properties["cache_read_input_tokens"])     { $SessionCacheReadTokens  += [int]$Usage.cache_read_input_tokens }
            if ($Usage.PSObject.Properties["cache_creation_input_tokens"]) { $SessionCacheWriteTokens += [int]$Usage.cache_creation_input_tokens }
        }
    }

    if ($SessionMessages -eq 0) { continue }

    # Duração da sessão
    $SessionDuration = if ($SessionFirstTs -and $SessionLastTs) {
        ($SessionLastTs - $SessionFirstTs).TotalMinutes
    } else { 0 }

    # Acumular totais globais
    $TotalInputTokens      += $SessionInputTokens
    $TotalOutputTokens     += $SessionOutputTokens
    $TotalCacheReadTokens  += $SessionCacheReadTokens
    $TotalCacheWriteTokens += $SessionCacheWriteTokens
    $TotalCostUSD          += $SessionCostUSD
    $TotalMessages         += $SessionMessages

    if ($SessionFirstTs) {
        if (-not $FirstTimestamp -or $SessionFirstTs -lt $FirstTimestamp) { $FirstTimestamp = $SessionFirstTs }
        if (-not $LastTimestamp  -or $SessionLastTs  -gt $LastTimestamp)  { $LastTimestamp  = $SessionLastTs  }
    }

    $Sessions += [PSCustomObject]@{
        File         = $File.Name
        Messages     = $SessionMessages
        InputTokens  = $SessionInputTokens
        OutputTokens = $SessionOutputTokens
        CacheRead    = $SessionCacheReadTokens
        CacheWrite   = $SessionCacheWriteTokens
        CostUSD      = [math]::Round($SessionCostUSD, 4)
        DurationMin  = [math]::Round($SessionDuration, 1)
        Start        = if ($SessionFirstTs) { $SessionFirstTs.ToString("dd/MM/yyyy HH:mm") } else { "—" }
    }
}

# ── Resumo Global ──────────────────────────────────────────
$TotalDurationMin = if ($FirstTimestamp -and $LastTimestamp) {
    ($LastTimestamp - $FirstTimestamp).TotalMinutes
} else { 0 }

$TotalTokens = $TotalInputTokens + $TotalOutputTokens

Write-Host "📊 RESUMO GLOBAL" -ForegroundColor Yellow
Write-Host "─────────────────────────────────────────────────────"
Write-Host ("  Período:         {0} → {1}" -f `
    (if ($FirstTimestamp) { $FirstTimestamp.ToString("dd/MM/yyyy HH:mm") } else { "—" }),
    (if ($LastTimestamp)  { $LastTimestamp.ToString("dd/MM/yyyy HH:mm")  } else { "—" }))
Write-Host ("  Duração total:   {0:F1} horas  ({1:F0} minutos)" -f ($TotalDurationMin / 60), $TotalDurationMin) -ForegroundColor Green
Write-Host ("  Sessões (arqs):  {0}" -f $Sessions.Count)
Write-Host ("  Mensagens:       {0}" -f $TotalMessages)
Write-Host ""
Write-Host "🪙 TOKENS" -ForegroundColor Yellow
Write-Host "─────────────────────────────────────────────────────"
Write-Host ("  Input:           {0:N0}" -f $TotalInputTokens)
Write-Host ("  Output:          {0:N0}" -f $TotalOutputTokens)
Write-Host ("  Cache read:      {0:N0}  (economia de custo)" -f $TotalCacheReadTokens) -ForegroundColor DarkGreen
Write-Host ("  Cache write:     {0:N0}" -f $TotalCacheWriteTokens)
Write-Host ("  TOTAL (I+O):     {0:N0}" -f $TotalTokens) -ForegroundColor Cyan
Write-Host ""

if ($TotalCostUSD -gt 0) {
    Write-Host ("💵 CUSTO ESTIMADO: USD {0:F4}  (≈ BRL {1:F2})" -f $TotalCostUSD, ($TotalCostUSD * 5.7)) -ForegroundColor Magenta
    Write-Host ""
}

# ── Detalhamento por Sessão ────────────────────────────────
if ($Sessions.Count -gt 0) {
    Write-Host "📁 DETALHAMENTO POR SESSÃO" -ForegroundColor Yellow
    Write-Host "─────────────────────────────────────────────────────"
    $Sessions |
        Sort-Object { if ($_.Start -ne "—") { [datetime]::ParseExact($_.Start, "dd/MM/yyyy HH:mm", $null) } else { [datetime]::MinValue } } |
        Format-Table `
            @{L="Início";       E={$_.Start}; W=18},
            @{L="Msgs";         E={$_.Messages}; W=5; A="Right"},
            @{L="Input Tok";    E={"{0:N0}" -f $_.InputTokens}; W=12; A="Right"},
            @{L="Output Tok";   E={"{0:N0}" -f $_.OutputTokens}; W=12; A="Right"},
            @{L="Cache R";      E={"{0:N0}" -f $_.CacheRead}; W=10; A="Right"},
            @{L="Dur (min)";    E={$_.DurationMin}; W=10; A="Right"},
            @{L="Custo USD";    E={$_.CostUSD}; W=10; A="Right"} `
        -AutoSize
}

Write-Host ""
Write-Host "✅ Análise concluída." -ForegroundColor Green
