const { Client } = require('ssh2');
const fs = require('fs');
const path = require('path');

const SSH_KEY_PATH = process.env.SSH_IDENTITY_FILE || path.resolve(__dirname, '../../keys/id_ed25519_redes_n1');
const SSH_HOST_PUBLIC_KEY = process.env.SSH_HOST_PUBLIC_KEY || '/etc/ssh/ssh_host_ed25519_key.pub';

// A API e o sshd executam no mesmo Debian. A chave pública local é a âncora de confiança.
const getSshConfig = () => {
  const [type, encoded] = fs.readFileSync(SSH_HOST_PUBLIC_KEY, 'utf8').trim().split(/\s+/);
  if (type !== 'ssh-ed25519' || !encoded) throw new Error('Chave de host Ed25519 inválida.');
  const trustedKey = Buffer.from(encoded, 'base64');
  return {
    host: process.env.SSH_HOST || '192.168.100.10',
    port: Number(process.env.SSH_PORT || 22),
    username: 'administrador',
    algorithms: { serverHostKey: ['ssh-ed25519'] },
    hostVerifier: key => Buffer.isBuffer(key) && key.equals(trustedKey),
    privateKey: fs.readFileSync(SSH_KEY_PATH)
  };
};

// Executa um comando via SSH2 com chave privada
const executeSshCommand = (command) => {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn.on('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) {
          conn.end();
          return reject(err);
        }
        let stdout = '';
        let stderr = '';
        stream.on('close', (code) => {
          conn.end();
          if (code !== 0) {
            return reject(new Error(`Comando falhou com código ${code}: ${stderr}`));
          }
          resolve(stdout.trim());
        }).on('data', (data) => {
          stdout += data.toString();
        }).stderr.on('data', (data) => {
          stderr += data.toString();
        });
      });
    }).on('error', (err) => {
      reject(err);
    }).connect(getSshConfig());
  });
};

// 1. Consultar hostname atual e usuário SSH
const getSystemInfoSsh = async () => {
  const user = await executeSshCommand('whoami');
  const hostname = await executeSshCommand('hostnamectl --static');
  return { user, hostname };
};

// 2. Operação predefinida: Alteração reversível do Hostname via SSH
const changeAndRestoreHostname = async (tempHostname) => {
  // Validação estrita do novo nome (apenas letras, números e hífens)
  if (!/^[a-zA-Z0-9-]+$/.test(tempHostname)) {
    throw new Error('Nome de host inválido. Use apenas letras, números e hífens.');
  }

  // A. Guardar o nome original
  const originalHostname = await executeSshCommand('hostnamectl --static');
  // O valor lido também passa pela lista permitida antes de voltar a um comando remoto.
  if (!/^[a-zA-Z0-9-]{1,63}$/.test(originalHostname)) throw new Error('Hostname atual fora do formato permitido.');

  // B. Alterar para o nome temporário predefinido
  await executeSshCommand(`sudo hostnamectl set-hostname ${tempHostname}`);
  const changedHostname = await executeSshCommand('hostnamectl --static');

  // C. Restaurar o nome original
  await executeSshCommand(`sudo hostnamectl set-hostname "${originalHostname}"`);
  const restoredHostname = await executeSshCommand('hostnamectl --static');

  return {
    originalHostname,
    tempHostnameApplied: changedHostname,
    restoredHostname,
    success: restoredHostname === originalHostname
  };
};

// Nova conexão autenticada por chave, com verificação da chave de host (seção 5.3, p.3).
const verifySshConnection = async () => {
  const user = await executeSshCommand('whoami');
  if (!user) throw new Error('sessão SSH sem resposta');
  return true;
};

module.exports = { getSystemInfoSsh, changeAndRestoreHostname, verifySshConnection };
