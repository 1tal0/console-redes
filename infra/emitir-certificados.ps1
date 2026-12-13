[CmdletBinding()]
param(
    [string]$PainelCsr,
    [string]$ImpressaoCsr,
    [string]$IpAgente = '192.168.56.1',
    [string]$IpPainel = '192.168.100.10',
    [string]$NomePainel = 'console.empresa.test'
)
$ErrorActionPreference = 'Stop'
$opensslCommand = Get-Command openssl.exe -ErrorAction SilentlyContinue
$openssl = if ($opensslCommand) { $opensslCommand.Source } else { Join-Path $env:ProgramFiles 'Git/usr/bin/openssl.exe' }
if (!(Test-Path -LiteralPath $openssl)) { throw 'OpenSSL não encontrado.' }
foreach ($ip in @($IpAgente, $IpPainel)) {
    if ([Net.IPAddress]::Parse($ip).AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork) { throw 'Informe IPv4.' }
}
if ($NomePainel -notmatch '^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$') { throw 'Nome DNS inválido.' }
$privateDir = Join-Path $env:LOCALAPPDATA 'ConsoleN2/pki-private'
$publicDir = Join-Path $env:LOCALAPPDATA 'ConsoleN2/pki-public'
[IO.Directory]::CreateDirectory($privateDir) | Out-Null
$security = New-Object Security.AccessControl.DirectorySecurity
$security.SetAccessRuleProtection($true, $false)
foreach ($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User, [Security.Principal.SecurityIdentifier]'S-1-5-18')) {
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
    $security.AddAccessRule($rule)
}
$directory = [IO.DirectoryInfo]::new($privateDir)
$directory.SetAccessControl($security)
[IO.Directory]::CreateDirectory($publicDir) | Out-Null

function Invoke-SSL {
    & $openssl @args
    if ($LASTEXITCODE -ne 0) { throw "OpenSSL falhou em $($args[0])." }
}
function Issue-Certificate([string]$Csr, [string]$Cert, [string]$San) {
    $extensions = Join-Path $privateDir ("ext-" + [guid]::NewGuid() + ".cnf")
    $candidate = "$Cert.$([guid]::NewGuid()).tmp"
    try {
        [IO.File]::WriteAllLines($extensions, @('basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment','extendedKeyUsage=serverAuth',"subjectAltName=$San"))
        $serial = (Invoke-SSL rand -hex 16).Trim()
        Invoke-SSL x509 -req -in $Csr -CA $caCert -CAkey $caKey -set_serial "0x$serial" -days 365 -sha256 -extfile $extensions -out $candidate
        Invoke-SSL verify -CAfile $caCert $candidate
        Move-Item -LiteralPath $candidate -Destination $Cert -Force
    } finally {
        foreach ($file in @($extensions,$candidate)) { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file } }
    }
}
$caCert = Join-Path $privateDir 'ca.crt'
$caKey = Join-Path $privateDir 'ca.key'
if (!(Test-Path -LiteralPath $caKey)) {
    if (Test-Path -LiteralPath $caCert) { throw 'CA sem chave. Restaure o backup da CA.' }
    Invoke-SSL req -x509 -newkey rsa:3072 -nodes -keyout $caKey -out $caCert -days 1825 -sha256 -subj '/CN=Console N2 Lab CA' -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign'
}
if (!(Test-Path -LiteralPath $caCert)) { throw 'Certificado da CA ausente. Restaure seu backup.' }
Copy-Item -LiteralPath $caCert -Destination (Join-Path $publicDir 'ca.crt') -Force
$agentKey = Join-Path $privateDir 'agent.key'
$agentCert = Join-Path $privateDir 'agent.crt'
if (!(Test-Path -LiteralPath $agentKey)) {
    if (Test-Path -LiteralPath $agentCert) { throw 'Certificado do agente sem chave.' }
    Invoke-SSL genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out $agentKey
}
if (!(Test-Path -LiteralPath $agentCert)) {
    $csr = Join-Path $privateDir 'agent.csr'
    Invoke-SSL req -new -key $agentKey -subj '/CN=Console N2 Agent' -out $csr
    Issue-Certificate $csr $agentCert "IP:$IpAgente"
}
Invoke-SSL verify -verify_ip $IpAgente -CAfile $caCert $agentCert
if ($PainelCsr) {
    if ($ImpressaoCsr -notmatch '^[0-9a-fA-F]{64}$' -or (Get-FileHash -LiteralPath $PainelCsr -Algorithm SHA256).Hash -ne $ImpressaoCsr) { throw 'Confira o SHA-256 do CSR diretamente no console Debian.' }
    Invoke-SSL req -in $PainelCsr -noout -verify
    $panelCert = Join-Path $publicDir 'painel.crt'
    Issue-Certificate $PainelCsr $panelCert "DNS:$NomePainel,IP:$IpPainel"
    Invoke-SSL verify -verify_hostname $NomePainel -CAfile $caCert $panelCert
}
Write-Output ('SHA-256 do arquivo público ca.crt: ' + (Get-FileHash -LiteralPath $caCert -Algorithm SHA256).Hash)

