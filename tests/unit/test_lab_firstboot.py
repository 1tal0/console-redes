"""Regressão do impasse do primeiro boot dos clones (T-VDI-01, 13/12/2026).

lab-firstboot.service é Type=oneshot e ordenado antes (Before=) de xrdp/ssh. Um `systemctl restart` bloqueante
de uma dessas unidades dentro do script espera o fim da própria unidade oneshot: o job só termina no
TimeoutStartSec, o script é morto e /Lab/FirstbootDone nunca é gravado. Executar: python -m unittest tests/unit/test_lab_firstboot.py
"""
import re
import shlex
import subprocess
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parents[2] / 'infra' / 'base-image'
SCRIPT = (BASE / 'lab-firstboot.sh').read_text(encoding='utf-8')
UNIT = (BASE / 'lab-firstboot.service').read_text(encoding='utf-8')
NET_UNIT = (BASE / 'lab-dhcp-identity.service').read_text(encoding='utf-8')


def before_units():
    units = set()
    for line in UNIT.splitlines():
        if line.startswith('Before='):
            units.update(line.split('=', 1)[1].split())
    return units


def systemctl_calls():
    for line in SCRIPT.splitlines():
        code = line.split('#', 1)[0]
        for part in re.split(r'&&|\|\||;', code):
            words = shlex.split(part.strip()) if part.strip() else []
            if words and words[0] == 'systemctl':
                yield words


class LabFirstbootTest(unittest.TestCase):
    def test_servicos_de_acesso_sobem_depois_do_firstboot(self):
        self.assertTrue({'xrdp.service', 'ssh.service'} <= before_units())

    def test_nao_espera_unidades_ordenadas_depois_dele(self):
        ordenadas = {u.removesuffix('.service') for u in before_units()}
        for words in systemctl_calls():
            if not {'restart', 'start', 'reload', 'try-restart'} & set(words):
                continue
            alvos = {w.removesuffix('.service') for w in words[1:] if not w.startswith('-')}
            if alvos & ordenadas:
                self.assertIn('--no-block', words, f'chamada bloqueante causaria impasse: {" ".join(words)}')

    def test_marca_de_prontidao_vem_depois_da_marca_local(self):
        self.assertLess(SCRIPT.index('touch "$MARK"'), SCRIPT.index('guestproperty set /Lab/FirstbootDone 1\n'
                                                                       'echo "identidade'))

    def test_regenera_chaves_e_certificado(self):
        self.assertIn('ssh-keygen -A', SCRIPT)
        self.assertIn('make-ssl-cert generate-default-snakeoil --force-overwrite', SCRIPT)

    # A15-PEND-005: identidade DHCP própria antes da rede, uma vez por instância.
    def _net_block(self):
        start = SCRIPT.index('if [ "${1:-}" = "--identidade-rede" ]; then')
        return SCRIPT[start:SCRIPT.index('\nfi\n', start)]

    def test_identidade_dhcp_antes_da_rede(self):
        directives = dict(line.split('=', 1) for line in NET_UNIT.splitlines() if '=' in line and not line.startswith('#'))
        self.assertEqual(directives['DefaultDependencies'], 'no')
        before = set(directives['Before'].split())
        self.assertTrue({'network-pre.target', 'networking.service', 'ifup@enp0s3.service', 'NetworkManager.service'} <= before)
        self.assertNotIn('network', directives.get('After', ''), 'não pode esperar a rede')
        self.assertEqual(directives['ConditionPathExists'], '!/var/lib/lab-dhcp-identity.done')
        self.assertEqual(directives['ExecStart'], '/usr/local/sbin/lab-firstboot --identidade-rede')

    def test_identidade_dhcp_remove_duid_e_marca_uma_vez(self):
        block = self._net_block()
        self.assertIn('/var/lib/dhcpcd/duid', block)
        self.assertIn('/var/lib/dhcpcd/secret', block)
        self.assertIn('touch "$NET_MARK"', block)
        self.assertIn('[ -f "$NET_MARK" ] && {', block)
        self.assertNotIn('sleep', block, 'sem atrasos arbitrários na etapa de rede')
        self.assertLess(SCRIPT.index('--identidade-rede" ]; then'), SCRIPT.index('for _ in $(seq 1 60)'),
                        'a etapa de rede termina antes da espera pelas guest properties')

    def test_sintaxe_bash(self):
        try:
            subprocess.run(['bash', '-n', str(BASE / 'lab-firstboot.sh')], check=True)
        except FileNotFoundError:
            self.skipTest('bash indisponível')


if __name__ == '__main__':
    unittest.main()
