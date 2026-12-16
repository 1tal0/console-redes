// Recorta as capturas reais do repositório para os slides (somente leitura das originais).
// Uso: node preparar-imagens.js   (a partir de docs/apresentacao-final/fonte)
const path = require('path');
const sharp = require('sharp');

const DOCS = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(__dirname, '..', 'imagens');

// [origem relativa a docs/, destino, recorte {left, top, width, height}]
const RECORTES = [
  ['documentacao-oficial/figuras/institucionais/logo-ifce.png', 'logo-ifce.png', null],
  ['documentacao-oficial/figuras/historico/n1-1/n11-portal-firefox.png', 's1-n11-portal.png',
    { left: 67, top: 76, width: 1213, height: 724 }],
  ['evidencias/validacao-final/05-servicos-estado-e-abas.png', 's1-n2-console.png',
    { left: 67, top: 76, width: 1213, height: 724 }],
  ['evidencias/prioridade-2/dns-painel.png', 's4-dns.png',
    { left: 256, top: 64, width: 1244, height: 590 }],
  ['evidencias/prioridade-2/dhcp-concessao-dinamica.png', 's4-dhcp.png',
    { left: 256, top: 64, width: 1244, height: 590 }],
  ['evidencias/prioridade-2/ntp-recovery.png', 's4-ntp.png',
    { left: 256, top: 64, width: 1244, height: 590 }],
  ['evidencias/laboratorio/T-VDI-01/rdp-02-tarefa-no-desktop.png', 's4-rdp.png',
    { left: 123, top: 50, width: 1100, height: 522 }],
];

(async () => {
  for (const [src, dst, crop] of RECORTES) {
    let img = sharp(path.join(DOCS, src));
    if (crop) img = img.extract(crop);
    await img.png().toFile(path.join(OUT, dst));
    console.log('ok', dst);
  }
})();
