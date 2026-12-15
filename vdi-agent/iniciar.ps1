[CmdletBinding()]
param([string]$ArquivoAmbiente = (Join-Path $env:LOCALAPPDATA 'ConsoleN2/pki-private/agent.env'))
# Inicia o vdi-agent com o ambiente privado e grava log diário com retenção de 14 arquivos.
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $ArquivoAmbiente -PathType Leaf)) { throw 'Configure o arquivo local de ambiente do agente.' }
$node = (Get-Command node.exe -ErrorAction Stop).Source
$logs = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
Get-ChildItem $logs -Filter 'agent-*.log' | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Force
# Um arquivo por início: o PowerShell da execução anterior (que faz o Out-File do *>>) pode ainda segurar o log
# por alguns instantes depois de Stop-ScheduledTask; reabrir o mesmo arquivo falhava e o agente não subia.
$log = Join-Path $logs ("agent-{0:yyyyMMdd-HHmmss}.log" -f (Get-Date))
# Parar a tarefa agendada encerra o PowerShell, mas não o node filho: encerra instâncias anteriores
# deste agente (mesmo arquivo de ambiente) para que a nova consiga a porta.
$ArquivoAmbiente = [IO.Path]::GetFullPath($ArquivoAmbiente)
$anterior = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains("--env-file=$ArquivoAmbiente") }
foreach ($p in $anterior) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
# Espera o término real do node antigo, que ainda segura a porta 4443.
foreach ($p in $anterior) { Wait-Process -Id $p.ProcessId -Timeout 20 -ErrorAction SilentlyContinue }
Push-Location -LiteralPath $PSScriptRoot
try {
    # Em PowerShell 5.1, stderr redirecionado de executável nativo vira erro: não interromper por isso.
    $ErrorActionPreference = 'Continue'
    & $node "--env-file=$ArquivoAmbiente" server.js *>> $log
    # Sem código do node (falha ao iniciar ou ao abrir o log): sai com erro para a tarefa repetir em 1 min.
    if ($null -eq $LASTEXITCODE -or $LASTEXITCODE -eq 0) { exit 1 }
    exit $LASTEXITCODE
} finally { Pop-Location }
