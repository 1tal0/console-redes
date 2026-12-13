const si = require('systeminformation');
const axios = require('axios');
const { SERVICES, safeStatus } = require('./serviceControlService');

const getServicesStatus = async () => {
  // Falha na consulta = estado desconhecido, nunca "falha" nem "parado" (seção 5, p.3).
  const entries = await Promise.all(SERVICES.map(async serviceName => [serviceName, await safeStatus(serviceName)]));
  return Object.fromEntries(entries);
};

// Latência = tempo de uma requisição HTTP GET completa do backend (Debian) ao Apache local.
// Não representa a latência de toda a aplicação nem a do navegador (seção 6, p.4).
const LATENCY_URL = process.env.LATENCY_URL || 'http://192.168.100.10/';
const checkHttpLatency = async () => {
  const start = Date.now();
  try {
    const response = await axios.get(LATENCY_URL, { timeout: 3000 });
    const duration = Date.now() - start;
    return {
      status: 'online',
      code: response.status,
      latencyMs: duration,
      measured: `HTTP GET ${LATENCY_URL} a partir do backend (Debian)`
    };
  } catch (error) {
    const duration = Date.now() - start;
    return {
      status: 'erro',
      code: error.response ? error.response.status : null,
      latencyMs: duration,
      measured: `HTTP GET ${LATENCY_URL} a partir do backend (Debian)`
    };
  }
};

// Agrupa todas as métricas do sistema e serviços
const getFullMetrics = async () => {
  const [cpu, mem, fs, time, services, http] = await Promise.all([
    si.currentLoad(),
    si.mem(),
    si.fsSize(),
    si.time(),
    getServicesStatus(),
    checkHttpLatency()
  ]);

  // Filtra o disco da partição raiz/portal
  const mainDisk = fs.find(disk => disk.mount === '/') || fs[0] || {};

  return {
    timestamp: new Date().toISOString(),
    source: { host: 'Debian-Server (backend)', collector: 'systeminformation (Node.js) + systemctl show', cpu: 'carga média desde a coleta anterior, %', memory: 'MiB (memória ativa)', disk: 'GB, partição /', uptime: 'segundos desde o boot' },
    uptime: Math.floor(time.uptime), // Uptime em segundos
    cpu: {
      usagePercent: Math.round(cpu.currentLoad)
    },
    memory: {
      totalMb: Math.round(mem.total / 1024 / 1024),
      usedMb: Math.round(mem.active / 1024 / 1024),
      freeMb: Math.round(mem.available / 1024 / 1024),
      usagePercent: Math.round((mem.active / mem.total) * 100)
    },
    disk: {
      mount: mainDisk.mount || '/',
      totalGb: (mainDisk.size / 1024 / 1024 / 1024).toFixed(1),
      usedGb: (mainDisk.used / 1024 / 1024 / 1024).toFixed(1),
      usagePercent: Math.round(mainDisk.use || 0)
    },
    services,
    httpTest: http
  };
};

module.exports = { getFullMetrics };