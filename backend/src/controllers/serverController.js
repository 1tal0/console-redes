const fs = require('node:fs');
const os = require('node:os');
const { getLabService } = require('../services/labService');

// Servidores conhecidos pelo console (seção 4, item 2, p.2). Um único servidor gerenciado (o Debian onde o
// backend executa) e o host físico do laboratório, que só é alcançado pelo agente e não é alvo de operações.
function osName() {
  try {
    return /^PRETTY_NAME="?([^"\n]+)"?$/m.exec(fs.readFileSync('/etc/os-release', 'utf8'))?.[1] || null;
  } catch {
    return null;
  }
}

function agentEndpoint() {
  try {
    return new URL(process.env.VDI_AGENT_URL || 'https://192.168.56.1:4443').host;
  } catch {
    return null;
  }
}

function labHost() {
  let agent;
  try {
    agent = getLabService().agentSummary();
  } catch {
    agent = { online: null, since: null, checkedAt: null, lastOkAt: null };
  }
  return {
    id: 'host-laboratorio',
    role: 'Host físico do laboratório virtual: executa o VirtualBox, o vdi-agent e as VMs LAB-*',
    selectable: false,
    agentEndpoint: agentEndpoint(),
    agent
  };
}

function getServers(_req, res) {
  return res.set('Cache-Control', 'no-store').json({
    collectedAt: new Date().toISOString(),
    source: 'backend do console (os/hostname, /etc/os-release) e último ciclo de verificação do vdi-agent (a cada 5 s)',
    managed: {
      id: 'debian',
      name: os.hostname(),
      address: process.env.CONSOLE_BIND_HOST || '192.168.100.10',
      network: 'rede interna lab 192.168.100.0/24',
      role: 'Servidor gerenciado: serviços da base, DNS, DHCP, Chrony, console e API',
      os: osName(),
      kernel: os.release(),
      uptimeSeconds: Math.floor(os.uptime()),
      selected: true
    },
    labHost: labHost()
  });
}

module.exports = { getServers };
