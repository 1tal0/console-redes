require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`Configure ${name} no ambiente privado do backend.`);
  return value;
}

module.exports = {
  port: process.env.PORT || 3000,
  jwtSecret: required('JWT_SECRET'),
  ftp: {
    host: process.env.FTP_HOST || '192.168.100.10',
    port: Number(process.env.FTP_PORT || 21),
    user: required('FTP_USER'),
    password: required('FTP_PASS'),
    secure: false
  }
};
