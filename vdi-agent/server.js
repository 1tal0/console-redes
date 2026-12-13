// Bootstrap do agente: TLS, catálogo e execução controlada do VBoxManage.
require('dotenv').config();
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { createAgent } = require('./agent');

const VBOXMANAGE = process.env.VBOXMANAGE_PATH || 'C:\Program Files\Oracle\VirtualBox\VBoxManage.exe';
const catalogPath = process.env.AGENT_CATALOG_PATH || path.resolve(__dirname, '../infra/base-image/catalogo.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

// Argumentos separados, sem shell; timeout por chamada.
function runVBox(args, { timeoutMs = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    execFile(VBOXMANAGE, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const failure = new Error(`VBoxManage ${args[0]} falhou: ${(stderr || error.message).trim().split(/\r?\n/)[0]}`);
          failure.timedOut = Boolean(error.killed);
          return reject(failure);
        }
        return resolve({ stdout: String(stdout), stderr: String(stderr) });
      });
  });
}

const app = createAgent({
  runVBox,
  catalog,
  token: process.env.VDI_AGENT_TOKEN,
  allowedIp: process.env.ALLOWED_CLIENT_IP || '192.168.56.10'
});

const port = Number(process.env.AGENT_TLS_PORT || 4443);
const host = process.env.BIND_HOST || '192.168.56.1';
https.createServer({
  key: fs.readFileSync(process.env.AGENT_TLS_KEY),
  cert: fs.readFileSync(process.env.AGENT_TLS_CERT),
  minVersion: 'TLSv1.2'
}, app).listen(port, host, () => {
  console.log(`${new Date().toISOString()} vdi-agent HTTPS em ${host}:${port}; catálogo ${catalogPath}`);
});
