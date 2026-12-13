#!/usr/bin/env python3
"""Carga controlada de NTP (PEND-017; seções 8.4 item 6, p.9, e 8.5, p.10).

Envia requisições NTPv4 modo cliente (UDP/123) ao servidor a uma taxa fixa e mede:
respostas, perdas, RTT (ms) e o offset estimado de cada resposta. Biblioteca padrão apenas.
Executar no Ubuntu (rede lab), sem privilégios:

    python3 -I tests/carga/ntp-carga.py --server 192.168.100.10 --rate 50 --duration 120 --out carga.csv

Usar somente na rede autorizada do laboratório (seção 8.4, p.10).
"""
import argparse
import csv
import ipaddress
import socket
import struct
import sys
import time

NTP_DELTA = 2208988800  # 1900-01-01 → 1970-01-01


def to_ntp(timestamp):
    seconds = int(timestamp) + NTP_DELTA
    fraction = int((timestamp % 1) * 2**32)
    return seconds, fraction


def from_ntp(seconds, fraction):
    return seconds - NTP_DELTA + fraction / 2**32


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--server', required=True)
    parser.add_argument('--rate', type=float, required=True, help='requisições por segundo (0,1 a 500)')
    parser.add_argument('--duration', type=float, required=True, help='segundos (1 a 1800)')
    parser.add_argument('--timeout', type=float, default=1.0)
    parser.add_argument('--out', required=True)
    args = parser.parse_args()

    server = ipaddress.IPv4Address(args.server)
    if not server in ipaddress.IPv4Network('192.168.100.0/24'):
        sys.exit('O servidor precisa estar na rede do laboratório (192.168.100.0/24).')
    if not 0.1 <= args.rate <= 500 or not 1 <= args.duration <= 1800:
        sys.exit('Taxa ou duração fora dos limites do experimento.')

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(args.timeout)
    interval = 1 / args.rate
    total = int(args.rate * args.duration)
    sent = answered = 0
    rtts = []
    started = time.monotonic()
    with open(args.out, 'w', newline='') as handle:
        writer = csv.writer(handle)
        writer.writerow(['utc', 'seq', 'answered', 'rtt_ms', 'offset_ms', 'stratum'])
        for seq in range(total):
            target = started + seq * interval
            delay = target - time.monotonic()
            if delay > 0:
                time.sleep(delay)
            t1 = time.time()
            packet = struct.pack('!B B B b 11I', (0 << 6) | (4 << 3) | 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, *to_ntp(t1))
            sock.sendto(packet, (str(server), 123))
            sent += 1
            try:
                data, _ = sock.recvfrom(512)
                t4 = time.time()
                fields = struct.unpack('!B B B b 11I', data[:48])
                stratum = fields[1]
                t2 = from_ntp(fields[11], fields[12])
                t3 = from_ntp(fields[13], fields[14])
                rtt = (t4 - t1) - (t3 - t2)
                offset = ((t2 - t1) + (t3 - t4)) / 2
                answered += 1
                rtts.append(rtt * 1000)
                writer.writerow([f'{t1:.6f}', seq, 1, f'{rtt * 1000:.3f}', f'{offset * 1000:.3f}', stratum])
            except (socket.timeout, struct.error):
                writer.writerow([f'{t1:.6f}', seq, 0, '', '', ''])
    elapsed = time.monotonic() - started
    rtts.sort()
    p = lambda q: rtts[min(len(rtts) - 1, int(q * len(rtts)))] if rtts else float('nan')
    print(f'enviadas={sent} respondidas={answered} perda={(1 - answered / sent) * 100 if sent else 0:.2f}% '
          f'taxa_real={sent / elapsed:.1f}/s rtt_p50={p(0.5):.3f}ms rtt_p95={p(0.95):.3f}ms rtt_max={p(1.0):.3f}ms')


if __name__ == '__main__':
    main()
