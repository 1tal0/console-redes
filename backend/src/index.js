const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const express = require('express');
const { port } = require('./config/env');

const key = fs.readFileSync(process.env.CONSOLE_TLS_KEY);
const cert = fs.readFileSync(process.env.CONSOLE_TLS_CERT);
const webRoot = path.resolve(__dirname, '../../frontend/dist');
const indexFile = path.join(webRoot, 'index.html');
fs.accessSync(indexFile, fs.constants.R_OK);
const app = require('./app');
const { getLabService } = require('./services/labService');
const panel = express();
panel.use(app);
panel.use('/api', (_req, res) => res.status(404).json({ error: 'Rota inexistente.' }));
panel.use(express.static(webRoot));
panel.get('/{*path}', (_req, res) => res.sendFile(indexFile));

const address = process.env.CONSOLE_BIND_HOST || '192.168.100.10';
const tlsPort = Number(process.env.CONSOLE_TLS_PORT || 3443);
const server = https.createServer({ key, cert, minVersion: 'TLSv1.2' }, panel);
server.listen(tlsPort, address, () => {
  console.log(`Console N2 HTTPS ativo em ${address}:${tlsPort}`);
  getLabService().start();
  if (process.env.CONSOLE_TRANSITION_HTTP === '1') {
    app.listen(port, process.env.CONSOLE_TRANSITION_HOST || address, () => {
      console.log('Listener HTTP temporário de transição ativo.');
    });
  }
});
