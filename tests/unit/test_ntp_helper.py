"""Testes do auxiliar infra/console-redes-ntp (regras allow/deny) sem tocar no Chrony real.
Executar: python3 -I tests/unit/test_ntp_helper.py"""
import runpy
import sys
import types
from pathlib import Path

# fcntl só existe em Linux; as funções testadas não o usam (permite rodar também no host Windows).
sys.modules.setdefault('fcntl', types.ModuleType('fcntl'))

helper = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'infra' / 'console-redes-ntp'), run_name='helper')
Failure = helper['Failure']
edit_client, parse_client, snapshot = helper['edit_client'], helper['parse_client'], helper['snapshot']

BASE = b'pool 2.debian.pool.ntp.org iburst\nallow 192.168.100.0/24\nallow 10.0.0.0/8 # manual\nlocal stratum 10\n'


def expect_failure(status, func, *args):
    try:
        func(*args)
    except Failure as error:
        assert error.status == status, (error.status, str(error))
        return
    raise AssertionError('Failure esperado')


def run():
    assert parse_client({'directive': 'allow', 'subnet': '192.168.100.20/32'}) == ('allow', '192.168.100.20/32')
    expect_failure(400, parse_client, {'directive': 'allow', 'subnet': '0.0.0.0/0'})            # fora da rede lab
    expect_failure(400, parse_client, {'directive': 'allow', 'subnet': '192.168.100.5/24'})     # não é endereço de rede
    expect_failure(400, parse_client, {'directive': 'allow; rm', 'subnet': '192.168.100.0/24'})
    expect_failure(400, parse_client, {'directive': 'allow', 'subnet': '192.168.100.0/24\nallow all'})
    expect_failure(400, parse_client, {'directive': 'allow', 'subnet': '192.168.100.0/24', 'extra': 1})

    created, diff = edit_client(BASE, 'create', {'directive': 'deny', 'subnet': '192.168.100.128/25'})
    assert created.endswith(b'deny 192.168.100.128/25\n') and diff == {'directive': 'deny', 'subnet': '192.168.100.128/25'}
    expect_failure(409, edit_client, BASE, 'create', {'directive': 'allow', 'subnet': '192.168.100.0/24'})
    removed, _ = edit_client(BASE, 'delete', {'directive': 'allow', 'subnet': '192.168.100.0/24'})
    assert b'allow 192.168.100.0/24' not in removed and b'allow 10.0.0.0/8 # manual' in removed
    expect_failure(409, edit_client, BASE, 'delete', {'directive': 'deny', 'subnet': '192.168.100.0/24'})

    view = snapshot(BASE)
    assert view['sources'][0]['host'] == '2.debian.pool.ntp.org'
    assert {'directive': 'allow', 'subnet': '192.168.100.0/24', 'editable': True} in view['clients']
    print('ok - test_ntp_helper (8 verificações)')


if __name__ == '__main__':
    try:
        run()
    except AssertionError as error:
        print('not ok -', error)
        sys.exit(1)
