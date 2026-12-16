// Gera docs/apresentacao-final/Console-N2-Apresentacao-Final.pptx (4 slides, 16:9).
// Diagramas desenhados com formas nativas (editáveis no PowerPoint); capturas em ../imagens.
// Uso: node preparar-imagens.js && node gerar-apresentacao.js
// Fontes dos dados: docs/04-infraestrutura.md, docs/documentacao-oficial (cap. 4, 15, 19, 20, 22),
// docs/DNS_BIND9.md, docs/DHCP_KEA.md, docs/NTP_CHRONY.md, frontend/ e backend/package.json.
const path = require('path');
const pptxgen = require('pptxgenjs');
const React = require('react');
const ReactDOMServer = require('react-dom/server');
const sharp = require('sharp');
const Fi = require('react-icons/fi');

const IMG = (f) => path.resolve(__dirname, '..', 'imagens', f);
const OUT = path.resolve(__dirname, '..', 'Console-N2-Apresentacao-Final.pptx');

// Paleta: tons do próprio console (ardósia, índigo, verde "ativo"); redes com cor fixa.
const K = {
  ink: '0F172A', text: '1E293B', muted: '475569', line: 'CBD5E1', soft: 'F1F5F9', white: 'FFFFFF',
  indigo: '4338CA', indigoT: 'E0E7FF',
  lab: '047857', labT: 'D1FAE5',        // rede interna lab
  adm: 'B45309', admT: 'FEF3C7',        // host-only (administração)
  nat: '64748B', natT: 'E2E8F0',        // NAT
};
const FONT = 'Calibri';
const W = 13.333;

async function icon(Comp, color, px = 256) {
  const svg = ReactDOMServer.renderToStaticMarkup(
    React.createElement(Comp, { color: '#' + color, size: px }));
  const buf = await sharp(Buffer.from(svg)).resize(px, px).png().toBuffer();
  return 'image/png;base64,' + buf.toString('base64');
}

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.author = 'Ítalo Renan Ferreira de Queiroz';
  pres.company = 'IFCE Campus Acopiara';
  pres.title = 'Console N2 — Apresentação final';
  pres.subject = 'Redes de Computadores II';
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

  pres.defineSlideMaster({
    title: 'CONTEUDO',
    background: { color: K.white },
    objects: [
      { text: { text: 'Console N2 · Redes de Computadores II · IFCE Campus Acopiara',
        options: { x: 0.5, y: 7.05, w: 8, h: 0.3, fontFace: FONT, fontSize: 10, color: K.muted, margin: 0 } } },
    ],
    slideNumber: { x: 12.33, y: 7.05, w: 0.5, h: 0.3, fontFace: FONT, fontSize: 10, color: K.muted, align: 'right' },
  });

  // ---------- auxiliares ----------
  const T = (s, text, o) => s.addText(text, { fontFace: FONT, color: K.text, margin: 0, isTextBox: true, valign: 'top', ...o });
  const title = (s, t) => T(s, t, { x: 0.5, y: 0.35, w: 12.33, h: 0.65, fontSize: 30, bold: true, color: K.ink, valign: 'middle' });
  const rect = (s, o) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { rectRadius: 0.08, line: { color: K.line, width: 1 }, fill: { color: K.white }, ...o });
  const line = (s, x1, y1, x2, y2, color, o = {}) => {
    const flipH = x2 < x1, flipV = y2 < y1;
    s.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
      flipH, flipV, line: { color, width: o.width || 1.5, dashType: o.dash || 'solid',
        endArrowType: o.end || undefined, beginArrowType: o.begin || undefined } });
  };
  const iconDot = (s, data, x, y, d, fill) => {
    s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill } });
    s.addImage({ data, x: x + d * 0.22, y: y + d * 0.22, w: d * 0.56, h: d * 0.56 });
  };
  const shot = (s, file, x, y, w, h, alt) => {
    s.addImage({ path: IMG(file), x, y, w, h, altText: alt });
    s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: K.white, transparency: 100 }, line: { color: K.line, width: 0.75 } });
  };

  const ic = {
    alert: await icon(Fi.FiAlertTriangle, K.white), check: await icon(Fi.FiCheckCircle, K.white),
    layout: await icon(Fi.FiLayout, K.white), server: await icon(Fi.FiServer, K.white),
    db: await icon(Fi.FiDatabase, K.white), cpu: await icon(Fi.FiHardDrive, K.white),
    tool: await icon(Fi.FiTool, K.white), activity: await icon(Fi.FiActivity, K.white),
    git: await icon(Fi.FiGitBranch, K.white), copy: await icon(Fi.FiCopy, K.white),
    shield: await icon(Fi.FiShield, K.white),
  };

  // =====================================================================
  // SLIDE 1 — Contextualização e evolução
  // =====================================================================
  {
    const s = pres.addSlide({ masterName: 'CONTEUDO' });
    s.addImage({ path: IMG('logo-ifce.png'), x: 0.5, y: 0.32, w: 1.97, h: 0.6, altText: 'Logotipo do IFCE Campus Acopiara' });
    T(s, [
      { text: 'Bacharelado em Engenharia de Software', options: { breakLine: true } },
      { text: 'Redes de Computadores II' },
    ], { x: 2.7, y: 0.36, w: 4.6, h: 0.55, fontSize: 12, color: K.muted, valign: 'middle' });
    T(s, [
      { text: 'Ítalo Renan Ferreira de Queiroz', options: { bold: true, color: K.text, breakLine: true } },
      { text: 'Prof. Dr. Matias Romário Pinheiro dos Santos · dezembro de 2026' },
    ], { x: 7.33, y: 0.36, w: 5.5, h: 0.55, fontSize: 12, color: K.muted, align: 'right', valign: 'middle' });

    T(s, 'Console N2', { x: 0.5, y: 1.12, w: 6, h: 0.75, fontSize: 40, bold: true, color: K.ink, valign: 'middle' });
    T(s, 'Administração centralizada, observável e auditável dos serviços de rede de um laboratório virtual',
      { x: 0.5, y: 1.88, w: 12.33, h: 0.4, fontSize: 16, color: K.muted });

    // Problema e solução
    const card = (y, ico, fill, head, body) => {
      rect(s, { x: 0.5, y, w: 5.3, h: 0.98, fill: { color: K.soft }, line: { color: K.soft } });
      iconDot(s, ico, 0.68, y + 0.22, 0.54, fill);
      T(s, [
        { text: head, options: { bold: true, color: K.ink, breakLine: true } },
        { text: body },
      ], { x: 1.38, y: y + 0.1, w: 4.3, h: 0.8, fontSize: 14, valign: 'middle' });
    };
    card(2.55, ic.alert, K.adm, 'Problema',
      'Serviços operados por comandos manuais no terminal, sem visão única nem registro de quem alterou o quê.');
    card(3.67, ic.check, K.lab, 'Solução',
      'Console web em HTTPS que opera, monitora e audita os serviços de rede e um laboratório de VMs.');

    // Antes e depois
    T(s, [{ text: 'Antes · N1.1  ', options: { bold: true, color: K.ink } }, { text: 'página estática, HTTP :80' }],
      { x: 6.1, y: 2.5, w: 3.3, h: 0.3, fontSize: 12, color: K.muted });
    T(s, [{ text: 'Depois · N2  ', options: { bold: true, color: K.ink } }, { text: 'console, HTTPS :3443' }],
      { x: 9.53, y: 2.5, w: 3.3, h: 0.3, fontSize: 12, color: K.muted });
    shot(s, 's1-n11-portal.png', 6.1, 2.86, 3.3, 1.97, 'Página de status da N1.1 aberta no Firefox do Ubuntu');
    shot(s, 's1-n2-console.png', 9.53, 2.86, 3.3, 1.97, 'Tela Gestão de Serviços do Console N2 em console.empresa.test:3443');

    // Linha do tempo
    const yL = 5.4;
    line(s, 0.5, yL, 12.83, yL, K.line, { width: 2 });
    const fases = [
      ['N1.1', '10/09/2026', K.nat, 'Debian e Ubuntu no VirtualBox · IPv4 estático 192.168.100.0/24 · ping e Apache (HTTP 80)'],
      ['N1.2', '21 e 30/09/2026', K.adm, 'FTP integrado ao site (HTTP) · correio SMTP e IMAP · SSH por chave · captura de pacotes'],
      ['N2', '30/10 a 16/12/2026', K.indigo, 'Console: gestão, observabilidade e auditoria · DNS, DHCP e NTP · laboratório de VMs'],
    ];
    fases.forEach(([n, d, c, txt], i) => {
      const x = 0.5 + i * 4.19;
      s.addShape(pres.shapes.OVAL, { x: x + 0.05, y: yL - 0.13, w: 0.26, h: 0.26, fill: { color: c }, line: { color: K.white, width: 2 } });
      T(s, [{ text: n + '  ', options: { bold: true, color: c, fontSize: 18 } }, { text: d, options: { color: K.muted, fontSize: 12 } }],
        { x, y: yL + 0.25, w: 3.95, h: 0.38, valign: 'middle' });
      T(s, txt, { x, y: yL + 0.66, w: 3.95, h: 0.75, fontSize: 14 });
    });
  }

  // =====================================================================
  // SLIDE 2 — Tecnologias e arquitetura
  // =====================================================================
  {
    const s = pres.addSlide({ masterName: 'CONTEUDO' });
    title(s, 'Tecnologias e arquitetura');

    const tecs = [
      [ic.layout, 'Frontend', 'React 19 · Tailwind CSS 4'],
      [ic.server, 'Backend', 'Node.js · Express 5 · API em HTTPS'],
      [ic.db, 'Persistência', 'SQLite: usuários, sessões, operações, auditoria, versões'],
      [ic.cpu, 'Infraestrutura', 'Debian 13 · Ubuntu 25.04 · VirtualBox 7.2 · systemd'],
      [ic.tool, 'Automação', 'auxiliares root em Python · Bash e PowerShell · agente vdi-agent'],
    ];
    tecs.forEach(([ico, h, b], i) => {
      const y = 1.3 + i * 0.86;
      iconDot(s, ico, 0.5, y + 0.06, 0.5, K.indigo);
      T(s, [{ text: h, options: { bold: true, color: K.ink, breakLine: true } }, { text: b, options: { color: K.muted } }],
        { x: 1.15, y, w: 3.65, h: 0.78, fontSize: 14 });
    });

    // Diagrama
    // Debian
    rect(s, { x: 5.2, y: 1.25, w: 5.2, h: 4.3, fill: { color: K.soft }, line: { color: K.lab, width: 1.25 } });
    T(s, [{ text: 'Debian-Server ', options: { bold: true, color: K.ink } }, { text: '192.168.100.10', options: { color: K.lab } }],
      { x: 5.38, y: 1.33, w: 4.9, h: 0.3, fontSize: 13 });
    const node = (x, y, w, h, head, sub, fill = K.white, border = K.line) => {
      rect(s, { x, y, w, h, fill: { color: fill }, line: { color: border, width: 1 } });
      T(s, [{ text: head, options: { bold: true, color: K.ink, breakLine: !!sub } }, ...(sub ? [{ text: sub, options: { color: K.muted, fontSize: 11 } }] : [])],
        { x: x + 0.1, y: y + 0.05, w: w - 0.2, h: h - 0.1, fontSize: 13, align: 'center', valign: 'middle' });
    };
    node(5.4, 1.75, 1.55, 0.85, 'SQLite', 'estado e trilha');
    node(7.25, 1.75, 2.95, 0.85, 'React + API Express', 'sessão · RBAC · validação', K.indigoT, K.indigo);
    line(s, 7.25, 2.17, 6.95, 2.17, K.muted, { end: 'triangle', begin: 'triangle' });
    node(5.4, 2.95, 4.8, 0.7, 'Auxiliares root (Python)', 'sudo restrito · entrada JSON · execFile sem shell');
    line(s, 8.72, 2.6, 8.72, 2.95, K.muted, { end: 'triangle' });
    // serviços
    rect(s, { x: 5.4, y: 4.0, w: 4.8, h: 1.38, fill: { color: K.white }, line: { color: K.line } });
    T(s, 'Serviços Linux · systemd', { x: 5.5, y: 4.05, w: 4.6, h: 0.3, fontSize: 13, bold: true, color: K.ink, align: 'center' });
    ['Apache', 'vsftpd', 'Postfix', 'Dovecot', 'OpenSSH', 'BIND 9', 'Kea', 'Chrony'].forEach((n, i) => {
      const x = 5.55 + (i % 4) * 1.16, y = 4.42 + Math.floor(i / 4) * 0.46;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.06, h: 0.36, rectRadius: 0.06, fill: { color: K.labT }, line: { color: K.labT } });
      T(s, n, { x, y, w: 1.06, h: 0.36, fontSize: 12, color: K.lab, bold: true, align: 'center', valign: 'middle' });
    });
    line(s, 7.8, 3.65, 7.8, 4.0, K.muted, { end: 'triangle' });

    // Navegador
    node(10.85, 1.42, 1.98, 0.78, 'Navegador', 'Ubuntu · Firefox');
    line(s, 10.85, 1.82, 10.2, 1.82, K.indigo, { end: 'triangle', width: 2 });
    T(s, 'HTTPS 3443', { x: 10.85, y: 1.14, w: 1.98, h: 0.26, fontSize: 11, color: K.indigo, bold: true, align: 'center' });
    // Agente no host
    line(s, 10.2, 2.45, 11.05, 2.45, K.adm, { width: 2 });
    line(s, 11.05, 2.45, 11.05, 3.25, K.adm, { width: 2, end: 'triangle' });
    T(s, 'HTTPS 4443 · token + CA · host-only', { x: 11.15, y: 2.42, w: 1.68, h: 0.75, fontSize: 11, color: K.adm, bold: true });
    rect(s, { x: 10.85, y: 3.25, w: 1.98, h: 2.3, fill: { color: K.admT }, line: { color: K.adm, width: 1.25 } });
    T(s, [
      { text: 'Host Windows 11', options: { bold: true, color: K.ink, breakLine: true } },
      { text: 'vdi-agent (Node.js)', options: { breakLine: true } },
      { text: '↓ VBoxManage', options: { color: K.muted, breakLine: true } },
      { text: 'VirtualBox', options: { breakLine: true } },
      { text: '↓ clone · start · stop', options: { color: K.muted, breakLine: true } },
      { text: 'VMs LAB-*' },
    ], { x: 10.95, y: 3.33, w: 1.78, h: 2.15, fontSize: 12, align: 'center', valign: 'middle' });

    // Fluxo de uma operação
    T(s, 'Toda ação administrativa passa pelo backend, nesta ordem:', { x: 0.5, y: 5.78, w: 12.33, h: 0.3, fontSize: 13, color: K.muted });
    const passos = [['Autentica', 'sessão válida'], ['Autoriza', 'RBAC por ação'], ['Valida', 'lista fechada'],
      ['Registra', 'operação + auditoria'], ['Executa', 'auxiliar, sem shell'], ['Verifica', 'efeito real']];
    passos.forEach(([a, b], i) => {
      const x = 0.5 + i * 2.06;
      s.addShape(i === 0 ? pres.shapes.PENTAGON : pres.shapes.CHEVRON, { x, y: 6.15, w: 2.1, h: 0.66,
        fill: { color: i === 3 ? K.indigo : K.indigoT }, line: { color: K.white, width: 1 } });
      T(s, [{ text: a, options: { bold: true, breakLine: true } }, { text: b, options: { fontSize: 11 } }],
        { x: x + (i === 0 ? 0.12 : 0.36), y: 6.17, w: 1.5, h: 0.62, fontSize: 13, color: i === 3 ? K.white : K.indigo, align: 'center', valign: 'middle' });
    });
  }

  // =====================================================================
  // SLIDE 3 — Infraestrutura de rede e protocolos
  // =====================================================================
  {
    const s = pres.addSlide({ masterName: 'CONTEUDO' });
    title(s, 'Infraestrutura de rede e protocolos');

    const natChip = (x, y, txt) => {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 1.22, h: 0.3, rectRadius: 0.05, fill: { color: K.natT }, line: { color: K.natT } });
      T(s, txt, { x, y, w: 1.22, h: 0.3, fontSize: 11, color: K.text, align: 'center', valign: 'middle' });
    };

    // Host físico
    rect(s, { x: 0.5, y: 1.2, w: 8.1, h: 0.95, fill: { color: K.soft }, line: { color: K.nat, width: 1, dashType: 'dash' } });
    T(s, [{ text: 'Host físico · Windows 11', options: { bold: true, color: K.ink, breakLine: true } },
      { text: 'VirtualBox 7.2.16: cria as redes e as VMs', options: { color: K.muted } }],
      { x: 0.7, y: 1.28, w: 3.6, h: 0.8, fontSize: 13, valign: 'middle' });
    rect(s, { x: 5.0, y: 1.35, w: 3.4, h: 0.65, fill: { color: K.admT }, line: { color: K.adm } });
    T(s, [{ text: 'vdi-agent', options: { bold: true, color: K.ink } }, { text: '  192.168.56.1:4443', options: { color: K.adm, bold: true } }],
      { x: 5.0, y: 1.35, w: 3.4, h: 0.65, fontSize: 13, align: 'center', valign: 'middle' });

    // Barramento host-only
    const yA = 2.6;
    line(s, 0.5, yA, 8.6, yA, K.adm, { width: 3 });
    T(s, [{ text: 'Host-only 192.168.56.0/24', options: { bold: true, color: K.adm } }, { text: '  administração · sem DHCP', options: { color: K.muted } }],
      { x: 0.5, y: yA - 0.36, w: 4.3, h: 0.3, fontSize: 12 });
    line(s, 6.7, 2.0, 6.7, yA, K.adm, { width: 2 });

    // Debian
    const yD = 3.05, hD = 1.6;
    rect(s, { x: 1.6, y: yD, w: 5.6, h: hD, fill: { color: K.white }, line: { color: K.ink, width: 1.5 } });
    line(s, 6.7, yA, 6.7, yD, K.adm, { width: 2 });
    T(s, [{ text: 'Debian-Server 13', options: { bold: true, color: K.ink, breakLine: true } },
      { text: 'enp0s9  ', options: { color: K.muted } }, { text: '192.168.56.10', options: { color: K.adm, bold: true, breakLine: true } },
      { text: 'enp0s8  ', options: { color: K.muted } }, { text: '192.168.100.10/24 (estático)', options: { color: K.lab, bold: true, breakLine: true } },
      { text: 'enp0s3  ', options: { color: K.muted } }, { text: 'NAT → Internet', options: { color: K.nat, bold: true } }],
      { x: 1.78, y: yD + 0.1, w: 2.8, h: hD - 0.2, fontSize: 12, valign: 'middle' });
    T(s, [{ text: 'Console HTTPS 3443', options: { bold: true, color: K.indigo, breakLine: true } },
      { text: 'DNS 53 · DHCP 67 · NTP 123', options: { bold: true, color: K.lab, breakLine: true } },
      { text: 'HTTP 80 · FTP 21 · SMTP 25', options: { breakLine: true } },
      { text: 'IMAP 143 · SSH 22' }],
      { x: 4.65, y: yD + 0.1, w: 2.45, h: hD - 0.2, fontSize: 12, valign: 'middle' });
    // Saída NAT do Debian
    natChip(7.38, yD + 0.65, 'NAT → Internet');
    line(s, 7.2, yD + 0.8, 7.38, yD + 0.8, K.nat, { width: 1.5 });

    // Barramento lab
    const yB = 5.1;
    line(s, 0.5, yB, 8.6, yB, K.lab, { width: 3 });
    line(s, 2.6, yD + hD, 2.6, yB, K.lab, { width: 2 });
    T(s, [{ text: 'Rede interna lab 192.168.100.0/24', options: { bold: true, color: K.lab } }, { text: '  serviços · sem gateway', options: { color: K.muted } }],
      { x: 2.75, y: yB - 0.36, w: 5.8, h: 0.3, fontSize: 12 });

    // Clientes
    const cli = (x, w, head, ip, extra) => {
      line(s, x + 0.4, yB, x + 0.4, yB + 0.3, K.lab, { width: 2 });
      rect(s, { x, y: yB + 0.3, w, h: 1.2, fill: { color: K.labT }, line: { color: K.lab } });
      T(s, [{ text: head, options: { bold: true, color: K.ink, breakLine: true } },
        { text: ip, options: { bold: true, color: K.lab, breakLine: true } }, { text: extra, options: { color: K.muted } }],
        { x: x + 0.15, y: yB + 0.35, w: w - 0.3, h: 1.1, fontSize: 12, valign: 'middle' });
    };
    cli(0.5, 2.55, 'Ubuntu 25.04 (cliente)', '.20 · reserva DHCP', 'Firefox · dig · cliente RDP · NAT');
    cli(3.25, 2.55, 'VMs LAB-* (clones)', '.100–.150 · faixa DHCP', 'xrdp 3389 · NAT');
    // Fluxos sobre a rede lab
    rect(s, { x: 6.0, y: yB + 0.3, w: 2.6, h: 1.2, fill: { color: K.white }, line: { color: K.line } });
    T(s, [{ text: 'Fluxos principais', options: { bold: true, color: K.ink, breakLine: true } },
      { text: 'Ubuntu → Debian: 3443, 53, 67/68, 123, 80, 21, 25, 143', options: { breakLine: true } },
      { text: 'Ubuntu → LAB-*: RDP 3389', options: { breakLine: true } },
      { text: 'Debian → agente: HTTPS 4443' }],
      { x: 6.1, y: yB + 0.35, w: 2.4, h: 1.1, fontSize: 11, valign: 'middle' });

    // Tabela de serviços
    const hd = { bold: true, color: K.white, fill: { color: K.ink } };
    const rows = [
      ['Console N2', 'HTTPS', 'TCP 3443'], ['Apache', 'HTTP', 'TCP 80'], ['vsftpd', 'FTP', 'TCP 21 + 30000–30010'],
      ['Postfix', 'SMTP', 'TCP 25'], ['Dovecot', 'IMAP', 'TCP 143'], ['OpenSSH', 'SSH', 'TCP 22'],
      ['BIND 9', 'DNS', 'UDP/TCP 53'], ['Kea', 'DHCP', 'UDP 67/68'], ['Chrony', 'NTP', 'UDP 123'],
      ['vdi-agent', 'HTTPS', 'TCP 4443'], ['xrdp (LAB-*)', 'RDP', 'TCP 3389'],
    ];
    const tdata = [[{ text: 'Tecnologia', options: hd }, { text: 'Protocolo', options: hd }, { text: 'Porta', options: hd }],
      ...rows.map((r, i) => r.map((c, j) => ({ text: c, options: {
        fill: { color: i % 2 ? K.white : K.soft }, bold: j === 1,
        color: (j === 2 && /UDP/.test(c)) ? K.lab : K.text } })))];
    s.addTable(tdata, { x: 8.9, y: 1.2, w: 3.93, colW: [1.28, 0.9, 1.75], rowH: 0.3, fontFace: FONT, fontSize: 12,
      margin: [0, 0.07, 0, 0.07], valign: 'middle', border: { type: 'solid', pt: 0.5, color: K.line } });

    // Segmentação
    rect(s, { x: 8.9, y: 4.95, w: 3.93, h: 1.95, fill: { color: K.soft }, line: { color: K.soft } });
    T(s, [
      { text: 'Segmentação e isolamento', options: { bold: true, color: K.ink, breakLine: true } },
      { text: 'Serviços sem TLS escutam só em 192.168.100.10', options: { bullet: true, breakLine: true } },
      { text: 'Na host-only, o Debian expõe só o SSH', options: { bullet: true, breakLine: true } },
      { text: 'BIND recursivo só para a rede lab', options: { bullet: true, breakLine: true } },
      { text: 'Kea só em enp0s8; Chrony allow 192.168.100.0/24', options: { bullet: true } },
    ], { x: 9.05, y: 5.03, w: 3.7, h: 1.8, fontSize: 12, paraSpaceAfter: 2, valign: 'middle' });
  }

  // =====================================================================
  // SLIDE 4 — Automação, segurança e resultados
  // =====================================================================
  {
    const s = pres.addSlide({ masterName: 'CONTEUDO' });
    title(s, 'Automação, segurança e resultados');

    const pilares = [
      [ic.activity, 'Gerência e observabilidade', 'estado systemd e saúde por protocolo a cada 5 s; logs'],
      [ic.git, 'Configuração versionada', 'validada antes de aplicar; histórico e restauração'],
      [ic.copy, 'Provisionamento de VMs', 'clone da base v1.3.0, IP por DHCP, prontidão RDP, cotas'],
      [ic.shield, 'Segurança', 'HTTPS, RBAC por ação, conta de menor privilégio, auditoria só de inserção'],
    ];
    pilares.forEach(([ico, h, b], i) => {
      const y = 1.25 + i * 1.0;
      iconDot(s, ico, 0.5, y + 0.08, 0.52, K.indigo);
      T(s, [{ text: h, options: { bold: true, color: K.ink, breakLine: true } }, { text: b, options: { color: K.muted } }],
        { x: 1.17, y, w: 3.6, h: 0.92, fontSize: 14 });
    });

    // Evidências 2x2
    const ev = [
      ['s4-dns.png', 'DNS: zona empresa.test com serial atualizado', 'Tela DNS (BIND 9) com os registros da zona empresa.test'],
      ['s4-dhcp.png', 'DHCP: concessão real no pool .100–.150', 'Tela DHCP (Kea) com concessão ativa do Ubuntu'],
      ['s4-ntp.png', 'NTP: queda e recuperação da fonte', 'Tela Sincronização NTP com o experimento de convergência'],
      ['s4-rdp.png', 'Laboratório: VM clonada com sessão RDP real', 'Sessão RDP do Ubuntu em uma VM LAB-* do operador1'],
    ];
    ev.forEach(([f, cap, alt], i) => {
      const x = 5.1 + (i % 2) * 3.94, y = 1.2 + Math.floor(i / 2) * 2.05;
      shot(s, f, x, y, 3.79, 1.65, alt);
      T(s, cap, { x, y: y + 1.68, w: 3.79, h: 0.3, fontSize: 12, color: K.muted });
    });

    // Resultados medidos
    const stats = [
      ['30/33', 'requisitos funcionais validados no ambiente'],
      ['100%', 'consultas NTP respondidas a 50 e 200/s'],
      ['≤ 0,55 ms', 'desvio do relógio do cliente'],
      ['89–133 s', 'do pedido à VM pronta para RDP'],
    ];
    stats.forEach(([n, l], i) => {
      const x = 0.5 + i * 3.1;
      T(s, n, { x, y: 5.45, w: 2.95, h: 0.55, fontSize: 28, bold: true, color: K.indigo });
      T(s, l, { x, y: 6.0, w: 3.0, h: 0.3, fontSize: 12, color: K.muted });
    });
    T(s, [{ text: 'Conclusão  ', options: { bold: true, color: K.ink } },
      { text: 'endereçamento, segmentação, DNS, DHCP, NTP e protocolos de aplicação aplicados e comprovados em uma rede real.' }],
      { x: 0.5, y: 6.47, w: 12.33, h: 0.4, fontSize: 14, color: K.text, valign: 'middle' });
  }

  // Grava sem entradas de pasta no ZIP (melhor compatibilidade com OneDrive/coedição).
  const JSZip = require('jszip');
  const orig = await JSZip.loadAsync(await pres.write({ outputType: 'nodebuffer' }));
  const zip = new JSZip();
  for (const n of Object.keys(orig.files)) {
    if (!orig.files[n].dir) zip.file(n, await orig.files[n].async('nodebuffer'), { createFolders: false });
  }
  require('fs').writeFileSync(OUT, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  console.log('gerado', OUT);
})();
