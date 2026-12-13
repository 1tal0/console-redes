[CmdletBinding()]
param([string]$ArquivoAmbiente = (Join-Path $env:LOCALAPPDATA 'ConsoleN2/pki-private/agent.env'))
# Inicia o vdi-agent com o ambiente privado e grava log diário com retenção de 14 arquivos.
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $ArquivoAmbiente -PathType Leaf)) { throw 'Configure o arquivo local de ambiente do agente.' }
$node = (Get-Command node.exe -ErrorAction Stop).Source
$logs = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
Get-ChildItem $logs -Filter 'agent-*.log' | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Force
$log = Join-Path $logs ("agent-{0:yyyyMMdd}.log" -f (Get-Date))
# Parar a tarefa agendada encerra o PowerShell, mas não o node filho: encerra instâncias anteriores
# deste agente (mesmo arquivo de ambiente) para que a nova consiga a porta.
$ArquivoAmbiente = [IO.Path]::GetFullPath($ArquivoAmbiente)
$anterior = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains("--env-file=$ArquivoAmbiente") }
foreach ($p in $anterior) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
Push-Location -LiteralPath $PSScriptRoot
try {
    # Em PowerShell 5.1, stderr redirecionado de executável nativo vira erro: não interromper por isso.
    $ErrorActionPreference = 'Continue'
    & $node "--env-file=$ArquivoAmbiente" server.js *>> $log
    exit $LASTEXITCODE
} finally { Pop-Location }
