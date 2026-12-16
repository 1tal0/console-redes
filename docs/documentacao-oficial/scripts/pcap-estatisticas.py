#!/usr/bin/env python3
# Uso: python3 scripts/pcap-estatisticas.py <arquivo.pcap> [...]. Os PCAP da N1.2 não são versionados (podem conter credenciais).
# Estatísticas de cabeçalho de um PCAP clássico (Ethernet). Não lê nem imprime payload de aplicação.
import struct, sys, collections, datetime
NOMES = {80:'HTTP',21:'FTP-controle',25:'SMTP',143:'IMAP',22:'SSH',53:'DNS',67:'DHCP',68:'DHCP',123:'NTP'}
def proto(sp, dp):
    for p in (sp, dp):
        if p in NOMES: return NOMES[p]
        if 30000 <= p <= 30010: return 'FTP-dados (30000-30010)'
    return f'outro'
def analisar(caminho):
    b = open(caminho, 'rb').read()
    magic = struct.unpack('<I', b[:4])[0]
    end = '<' if magic in (0xa1b2c3d4, 0xa1b23c4d) else '>'
    nano = magic in (0xa1b23c4d, 0x4d3cb2a1)
    _, _, _, _, _, snap, link = struct.unpack(end + 'IHHiIII', b[:24])
    off = 24; n = 0; t0 = t1 = None; tot = 0
    por_proto = collections.Counter(); bytes_proto = collections.Counter(); syn = collections.Counter(); rst = collections.Counter()
    hosts = collections.Counter(); l3 = collections.Counter()
    while off + 16 <= len(b):
        ts, tf, incl, orig = struct.unpack(end + 'IIII', b[off:off+16]); off += 16
        pkt = b[off:off+incl]; off += incl; n += 1; tot += orig
        t = ts + tf / (1e9 if nano else 1e6); t0 = t if t0 is None else min(t0, t); t1 = t if t1 is None else max(t1, t)
        if link != 1 or len(pkt) < 14: l3['nao-ethernet'] += 1; continue
        et = struct.unpack('!H', pkt[12:14])[0]
        if et == 0x0806: por_proto['ARP'] += 1; bytes_proto['ARP'] += orig; continue
        if et != 0x0800: l3[hex(et)] += 1; continue
        ihl = (pkt[14] & 15) * 4; pr = pkt[23]; src = '.'.join(map(str, pkt[26:30])); dst = '.'.join(map(str, pkt[30:34]))
        hosts[tuple(sorted((src, dst)))] += 1; l4 = 14 + ihl
        if pr == 1: por_proto['ICMP'] += 1; bytes_proto['ICMP'] += orig; continue
        if pr in (6, 17) and len(pkt) >= l4 + 4:
            sp, dp = struct.unpack('!HH', pkt[l4:l4+4]); nome = proto(sp, dp)
            nome = ('TCP ' if pr == 6 else 'UDP ') + nome; por_proto[nome] += 1; bytes_proto[nome] += orig
            if pr == 6 and len(pkt) >= l4 + 14:
                fl = pkt[l4+13]
                if fl & 0x02 and not fl & 0x10: syn[nome] += 1
                if fl & 0x04: rst[nome] += 1
        else: l3[f'ip-proto-{pr}'] += 1
    print(f'== {caminho.split("/")[-1]}: {n} pacotes, {tot} bytes, link={link}, snaplen={snap}')
    print(f'   início {datetime.datetime.fromtimestamp(t0, datetime.timezone.utc):%Y-%m-%d %H:%M:%S} UTC, duração {t1-t0:.1f} s')
    for k, v in sorted(por_proto.items(), key=lambda x: -x[1]): print(f'   {k}: {v} pacotes, {bytes_proto[k]} bytes, SYN={syn[k]}, RST={rst[k]}')
    print('   pares de hosts:', dict(hosts.most_common(6))); print('   outros:', dict(l3))
for c in sys.argv[1:]: analisar(c)
