[CmdletBinding()]
param([string]$Nome = 'ConsoleN2-vdi-agent')
# Registra o vdi-agent como tarefa agendada do usuário que administra as VMs (seção 8.3, p.7).
# Por que tarefa e não serviço do Windows: o VirtualBox (VBoxSVC) e o registro de VMs pertencem à sessão
# desse usuário; um serviço como LocalSystem não enxerga as VMs do projeto. Ver ADR-003.
$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'iniciar.ps1'
# conhost --headless: sem janela de console. Com o terminal padrão do Windows 11, um powershell.exe iniciado pela
# tarefa ganha uma janela/aba própria; fechá-la encerrava o agente com 0xC000013A (STATUS_CONTROL_C_EXIT),
# observado em 13 e 14/12/2026.
$acao = New-ScheduledTaskAction -Execute 'conhost.exe' `
    -Argument "--headless powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`"" `
    -WorkingDirectory $PSScriptRoot
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$config = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $Nome -Action $acao -Trigger $gatilho -Settings $config -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName $Nome
Start-Sleep -Seconds 5
Get-ScheduledTask -TaskName $Nome | Select-Object TaskName, State
Get-NetTCPConnection -State Listen -LocalPort 4443 -ErrorAction SilentlyContinue | Select-Object LocalAddress, LocalPort, OwningProcess
