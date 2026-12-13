[CmdletBinding()]
param([string]$ArquivoAmbiente = (Join-Path $env:LOCALAPPDATA 'ConsoleN2/pki-private/agent.env'))
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $ArquivoAmbiente -PathType Leaf)) { throw 'Configure o arquivo local de ambiente do agente.' }
$node = (Get-Command node.exe -ErrorAction Stop).Source
Push-Location -LiteralPath $PSScriptRoot
try {
    & $node "--env-file=$ArquivoAmbiente" server.js
    exit $LASTEXITCODE
} finally { Pop-Location }

