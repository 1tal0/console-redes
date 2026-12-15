const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

// Garantir pasta temporária
// Dados graváveis fora do código (o código fica somente leitura em /opt na implantação).
const uploadsDir = process.env.CONSOLE_UPLOAD_DIR || path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
}

// Inicializar Banco SQLite
require('./database/init');

const authRoutes = require('./routes/authRoutes');
const metricsRoutes = require('./routes/metricsRoutes');
const fileRoutes = require('./routes/fileRoutes');
const mailRoutes = require('./routes/mailRoutes');
const sshRoutes = require('./routes/sshRoutes');
const logRoutes = require('./routes/logRoutes');
const userRoutes = require('./routes/userRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const auditRoutes = require('./routes/auditRoutes');
const configRoutes = require('./routes/configRoutes');
const dnsRoutes = require('./routes/dnsRoutes');
const dhcpRoutes = require('./routes/dhcpRoutes');
const ntpRoutes = require('./routes/ntpRoutes');
const labRoutes = require('./routes/labRoutes');
const operationRoutes = require('./routes/operationRoutes');
const serverRoutes = require('./routes/serverRoutes');
const { auditRequest } = require('./middleware/auditMiddleware');
const { correlation } = require('./middleware/correlation');

const app = express();

app.use(cors());
app.use('/api', correlation, auditRequest);
app.use(express.json());

// Rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/metrics', metricsRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/mail', mailRoutes);
app.use('/api/ssh', sshRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/users', userRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/configs', configRoutes);
app.use('/api/dns', dnsRoutes);
app.use('/api/dhcp', dhcpRoutes);
app.use('/api/ntp', ntpRoutes);
app.use('/api/lab', labRoutes);
app.use('/api/operations', operationRoutes);
app.use('/api/servers', serverRoutes);

app.get('/api/health', (req, res) => {
  res.json({ status: 'online', server: 'Debian 13', timestamp: new Date() });
});

module.exports = app;
