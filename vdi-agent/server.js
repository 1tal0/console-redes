require('dotenv').config();
const express = require('express');
const { execFile } = require('child_process');
const net = require('net');
const https = require('node:https');
const os = require('os');
const fs = require('fs');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const app = express();
app.use(express.json());

const PORT = Number(process.env.AGENT_TLS_PORT || 4443);
const BIND_HOST = process.env.BIND_HOST || '192.168.56.1';
const ALLOWED_IP = process.env.ALLOWED_CLIENT_IP || '192.168.56.10';
const TOKEN = process.env.VDI_AGENT_TOKEN || '';
const VBOXMANAGE = process.env.VBOXMANAGE_PATH || 'C:\\Program Files\\Oracle\\VirtualBox\\VBoxManage.exe';
const PROTECTED_VMS = new Set(['BASE-LINUX-v1', 'Debian-Server', 'Ubuntu']);

function normalizeIp(ip) {
  if (!ip) return '';
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

app.use((req, res, next) => {
  const clientIp = normalizeIp(req.socket.remoteAddress);
  if (ALLOWED_IP && clientIp !== ALLOWED_IP && clientIp !== '127.0.0.1' && clientIp !== '::1') {
    return res.status(403).json({ error: 'Origem não autorizada', clientIp });
  }
  const auth = req.headers.authorization || '';
  if (!TOKEN || auth !== `Bearer ${TOKEN}`) {
    return res.status(401).json({ error: 'Token inválido ou ausente' });
  }
  next();
});

function assertLabVmName(name) {
  if (typeof name !== 'string' || !/^LAB-[A-Z0-9-]+$/.test(name)) {
    throw new Error('Nome de instância inválido. Use o padrão LAB-...');
  }
  if (PROTECTED_VMS.has(name)) {
    throw new Error('Operação bloqueada em VM protegida');
  }
}

async function runVBox(args) {
  const { stdout, stderr } = await execFileAsync(VBOXMANAGE, args, { timeout: 60000 });
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

function parseVmList(output) {
  const items = [];
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^"(.+)"\s+\{(.+)\}$/);
    if (match) {
      items.push({ name: match[1], uuid: match[2] });
    }
  }
  return items;
}

function checkTcpPort(host, port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    if (!host) return resolve(false);
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

app.get('/api/agent/inventory', async (req, res) => {
  try {
    const [{ stdout: versionOut }, { stdout: allOut }, { stdout: runningOut }] = await Promise.all([
      runVBox(['--version']),
      runVBox(['list', 'vms']),
      runVBox(['list', 'runningvms']),
    ]);

    let freeDiskBytes = null;
    if (fs.statfsSync) {
      const stats = fs.statfsSync('C:\\');
      freeDiskBytes = stats.bavail * stats.bsize;
    }

    res.json({
      host: {
        hostname: os.hostname(),
        platform: os.platform(),
        cpus: os.cpus().length,
        totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
        freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
        freeDiskGb: freeDiskBytes !== null ? Number((freeDiskBytes / (1024 ** 3)).toFixed(2)) : null,
        vboxVersion: versionOut,
      },
      registeredVms: parseVmList(allOut),
      runningVms: parseVmList(runningOut),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agent/provision', async (req, res) => {
  try {
    const { instanceName, baseImage = 'BASE-LINUX-v1', cpus = 1, memoryMb = 1024, ownerUsername = 'aluno' } = req.body;
    assertLabVmName(instanceName);

    if (baseImage !== 'BASE-LINUX-v1') {
      return res.status(400).json({ error: 'Imagem-base não permitida' });
    }
    if (![1, 2].includes(Number(cpus))) {
      return res.status(400).json({ error: 'Quantidade de vCPUs inválida (use 1 ou 2)' });
    }
    if (![1024, 2048, 4096].includes(Number(memoryMb))) {
      return res.status(400).json({ error: 'Memória inválida (use 1024, 2048 ou 4096 MB)' });
    }

    await runVBox(['clonevm', baseImage, '--name', instanceName, '--register']);
    await runVBox(['modifyvm', instanceName, '--cpus', String(cpus), '--memory', String(memoryMb), '--macaddress1', 'auto']);
    await runVBox(['guestproperty', 'set', instanceName, '/Lab/Owner', String(ownerUsername)]);
    await runVBox(['startvm', instanceName, '--type', 'headless']);

    const { stdout: infoOut } = await runVBox(['showvminfo', instanceName, '--machinereadable']);
    const uuidMatch = infoOut.match(/^UUID="(.+)"$/m);

    res.status(201).json({
      instanceName,
      uuid: uuidMatch ? uuidMatch[1] : null,
      status: 'running',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/agent/vms/:name/status', async (req, res) => {
  try {
    const { name } = req.params;
    assertLabVmName(name);

    const { stdout } = await runVBox(['showvminfo', name, '--machinereadable']);
    const props = {};
    for (const line of stdout.split(/\r?\n/)) {
      const idx = line.indexOf('=');
      if (idx > 0) {
        const key = line.slice(0, idx);
        const val = line.slice(idx + 1).replace(/^"|"$/g, '');
        props[key] = val;
      }
    }

    let ipAddress = null;
    try {
      const { stdout: guestIp } = await runVBox(['guestproperty', 'get', name, '/VirtualBox/GuestInfo/Net/0/V4/IP']);
      const valMatch = guestIp.match(/^Value:\s*(.+)$/m);
      if (valMatch && valMatch[1].trim() !== 'No value set!') {
        ipAddress = valMatch[1].trim();
      }
    } catch (_) {}

    const rdpReady = props.VMState === 'running' ? await checkTcpPort(ipAddress, 3389, 2000) : false;

    res.json({
      name,
      uuid: props.UUID || null,
      vmState: props.VMState || 'unknown',
      macAddress1: props.macaddress1 || null,
      ipAddress,
      rdpReady,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/agent/vms/:name/power', async (req, res) => {
  try {
    const { name } = req.params;
    const { action } = req.body;
    assertLabVmName(name);

    if (action === 'start') {
      await runVBox(['startvm', name, '--type', 'headless']);
    } else if (action === 'acpipowerbutton' || action === 'poweroff') {
      await runVBox(['controlvm', name, action]);
    } else {
      return res.status(400).json({ error: 'Ação inválida' });
    }

    res.json({ name, action, ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/agent/vms/:name', async (req, res) => {
  try {
    const { name } = req.params;
    assertLabVmName(name);

    try {
      await runVBox(['controlvm', name, 'poweroff']);
      await new Promise((r) => setTimeout(r, 2000));
    } catch (_) {}

    await runVBox(['unregistervm', name, '--delete']);
    res.json({ name, deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

if (!TOKEN) throw new Error('Configure VDI_AGENT_TOKEN antes de iniciar o agente.');
const server = https.createServer({
  key: fs.readFileSync(process.env.AGENT_TLS_KEY),
  cert: fs.readFileSync(process.env.AGENT_TLS_CERT),
  minVersion: 'TLSv1.2',
}, app);
server.listen(PORT, BIND_HOST, () => {
  console.log(`vdi-agent HTTPS escutando em ${BIND_HOST}:${PORT}`);
});
