#!/usr/bin/env python3
"""Validação no ambiente de RF-USR-01, RF-LOG-01 e RF-OPS-01 pela API HTTPS do console.
Executado no Debian. stdin: linha 1 = senha do teste-admin; linha 2 = senha de sudo (só para o teste de resultado
desconhecido). Senhas nunca vão para argv nem para a saída. Saída: JSON em stdout."""
import datetime, json, secrets, socket, ssl, string, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request

_gai = socket.getaddrinfo
socket.getaddrinfo = lambda h, *a, **k: _gai('192.168.100.10' if h == 'console.empresa.test' else h, *a, **k)
B = 'https://console.empresa.test:3443/api'
CTX = ssl.create_default_context(cafile='/home/italo/.local/share/console-n2/tls/ca.crt')
ADMIN_PW = sys.stdin.readline().rstrip('\n')
SUDO_PW = sys.stdin.readline().rstrip('\n')
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
rand_pw = lambda: ''.join(secrets.choice(string.ascii_letters + string.digits) for _ in range(20))
R = {'inicio': now(), 'rf_usr_01': [], 'rf_log_01': [], 'rf_ops_01': []}


def call(method, path, token=None, body=None, headers=None, timeout=60):
    req = urllib.request.Request(B + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={'Content-Type': 'application/json', **({'Authorization': 'Bearer ' + token} if token else {}),
                                          **(headers or {})})
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=timeout) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw) if raw else None
        except ValueError:
            return e.code, None
    except Exception as e:  # conexão cortada (teste do resultado desconhecido)
        return None, {'erro_conexao': type(e).__name__}


def login(user, pw):
    st, b = call('POST', '/auth/login', body={'username': user, 'password': pw})
    return b['token'] if st == 200 else None


def check(group, name, ok, detail):
    R[group].append({'verificacao': name, 'aprovado': bool(ok), 'detalhe': detail})


adm = login('teste-admin', ADMIN_PW)
assert adm, 'login do teste-admin falhou'
users = {u['username']: u for u in call('GET', '/users', adm)[1]['users']}

# Senhas novas e aleatórias para as contas de teste usadas nas recusas (ficam só na memória deste processo).
pw = {}
for name in ('operador1', 'leitor1'):
    u = users[name]
    pw[name] = rand_pw()
    st, _ = call('PUT', f"/users/{u['id']}", adm, {'name': u['name'], 'role': u['role'], 'permissions': u['permissions'],
                                                  'mailboxes': u['mailboxes'], 'password': pw[name]})
    assert st == 200, (name, st)
op = login('operador1', pw['operador1'])
leit = login('leitor1', pw['leitor1'])

# ---------------------------------------------------------------- RF-USR-01
G = 'rf_usr_01'
novo = 'rf-usr-' + secrets.token_hex(3)
npw = rand_pw()
st, b = call('POST', '/users', adm, {'name': 'Teste RF-USR-01', 'username': novo, 'password': npw, 'role': 'operador',
                                     'permissions': ['ftp.read'], 'mailboxes': []})
check(G, 'admin cria operador com permissão ftp.read', st == 201, [st, b])
nid = (b.get('user') or {}).get('id') or b.get('id')
t_novo = login(novo, npw)
st, me = call('GET', '/auth/me', t_novo)
check(G, 'novo usuário entra e recebe exatamente as permissões atribuídas',
      st == 200 and me['user']['permissions'] == ['ftp.read'] and me['user']['role'] == 'operador', [st, me and me.get('user')])
st, b = call('GET', '/files', t_novo)
check(G, 'permissão atribuída vale no recurso (ftp.read → listar arquivos)', st == 200, st)
st, b = call('POST', '/services/vsftpd/restart', t_novo)
check(G, 'permissão não atribuída é recusada (reiniciar vsftpd)', st == 403, [st, b])
st, b = call('PUT', f'/users/{nid}', adm, {'name': 'Teste RF-USR-01', 'role': 'operador', 'permissions': ['ftp.read', 'ftp.upload'], 'mailboxes': []})
check(G, 'admin altera permissões (acrescenta ftp.upload)', st == 200, [st, b])
st, me = call('GET', '/auth/me', t_novo)
check(G, 'alteração vale na sessão já aberta', st == 200 and sorted(me['user']['permissions']) == ['ftp.read', 'ftp.upload'],
      me and me.get('user', {}).get('permissions'))
st, b = call('POST', '/users', adm, {'name': 'x', 'username': 'rf-x', 'password': rand_pw(), 'role': 'operador', 'permissions': ['ftp.upload']})
check(G, 'permissão sem a dependência é recusada (ftp.upload sem ftp.read)', st == 400, [st, b])
st, b = call('POST', '/users', adm, {'name': 'x', 'username': 'rf-x', 'password': rand_pw(), 'role': 'superuser'})
check(G, 'perfil inexistente é recusado', st == 400, [st, b])
st, b = call('POST', '/users', adm, {'name': 'x', 'username': novo, 'password': rand_pw(), 'role': 'leitor'})
check(G, 'username duplicado é recusado', st == 409, [st, b])
st, b = call('POST', '/users', adm, {'name': 'x', 'username': 'rf-x', 'password': '123', 'role': 'leitor'})
check(G, 'senha curta é recusada', st == 400, [st, b])
st, b = call('PUT', f"/users/{users['teste-admin']['id']}", adm, {'name': users['teste-admin']['name'], 'role': 'leitor'})
check(G, 'admin não pode rebaixar o próprio perfil', st == 400, [st, b])
for who, tok in (('operador1', op), ('leitor1', leit), (novo, t_novo)):
    res = {
        'listar': call('GET', '/users', tok)[0],
        'criar': call('POST', '/users', tok, {'name': 'x', 'username': 'rf-y', 'password': rand_pw(), 'role': 'admin'})[0],
        'alterar': call('PUT', f'/users/{nid}', tok, {'name': 'x', 'role': 'admin', 'permissions': []})[0],
        'excluir': call('DELETE', f'/users/{nid}', tok)[0],
    }
    check(G, f'{who} (não admin) não lista, cria, altera nem exclui usuários', all(v == 403 for v in res.values()), res)
st, b = call('DELETE', f'/users/{nid}', adm)
check(G, 'admin exclui o usuário de teste', st == 200, [st, b])
check(G, 'usuário excluído não entra mais', login(novo, npw) is None, 'login recusado')
st, b = call('GET', '/auth/me', t_novo)
check(G, 'sessão do usuário excluído deixa de valer', st == 401, st)

# ---------------------------------------------------------------- RF-LOG-01
G = 'rf_log_01'
st, src = call('GET', '/logs/sources', adm)
check(G, 'fontes de log disponíveis', st == 200, src)
key = lambda e: e.get('cursor') or (e.get('time'), e.get('message'))
st, p1 = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'console', 'limit': 20}), adm)
st2, p2 = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'console', 'limit': 20, 'cursor': p1['nextCursor']}), adm)
k1, k2 = [key(e) for e in p1['entries']], [key(e) for e in p2['entries']]
times = [e['time'] for e in p1['entries'] + p2['entries'] if e.get('time')]
check(G, 'paginação por cursor: 2 páginas de 20 sem repetição e em ordem decrescente',
      st == st2 == 200 and len(k1) == 20 and len(k2) > 0 and not set(map(str, k1)) & set(map(str, k2)) and times == sorted(times, reverse=True),
      {'pagina1': len(k1), 'pagina2': len(k2), 'repetidas': len(set(map(str, k1)) & set(map(str, k2))),
       'primeira': times[:1], 'ultima': times[-1:], 'cursor_seguinte': bool(p2.get('nextCursor'))})
fim = datetime.datetime.now(datetime.timezone.utc)
ini = fim - datetime.timedelta(hours=2)
q = {'type': 'ntp', 'since': ini.isoformat(), 'until': fim.isoformat(), 'limit': 200}
st, b = call('GET', '/logs?' + urllib.parse.urlencode(q), adm)
fora = [e['time'] for e in b['entries'] if e.get('time') and not (ini.isoformat() <= e['time'] <= fim.isoformat())]
check(G, 'filtro de período (últimas 2 h, Chrony)', st == 200 and not fora, {'linhas': len(b['entries']), 'fora_do_periodo': fora[:3]})
st, b = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'system', 'priority': 4, 'limit': 50}), adm)
acima = [e for e in b['entries'] if e.get('priority') is not None and int(e['priority']) > 4]
check(G, 'filtro de prioridade (até warning = 4)', st == 200 and not acima, {'linhas': len(b['entries']), 'acima_de_4': len(acima)})
st, b = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'console', 'q': 'HTTPS ativo', 'since': (fim - datetime.timedelta(days=7)).isoformat(), 'limit': 50}), adm)
sem = [e['message'] for e in b['entries'] if 'https ativo' not in e['message'].lower()]
check(G, 'busca por texto combinada com período', st == 200 and b['entries'] and not sem, {'linhas': len(b['entries']), 'sem_o_texto': sem[:2]})
st, f1 = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'apache', 'limit': 10}), leit)
st2, f2 = call('GET', '/logs?' + urllib.parse.urlencode({'type': 'apache', 'limit': 10, 'cursor': f1.get('nextCursor') or 'f:10'}), leit)
check(G, 'leitor pagina o access.log do Apache (fonte permitida ao leitor)', st == st2 == 200 and f1['entries'] != f2['entries'],
      {'pagina1': len(f1['entries']), 'pagina2': len(f2['entries']), 'cursor': f1.get('nextCursor')})
res = {t: call('GET', '/logs?type=' + t, leit)[0] for t in ('system', 'auth', 'console')}
check(G, 'leitor não lê logs do sistema, de autenticação nem do console', all(v == 403 for v in res.values()), res)
res = {'cursor': call('GET', '/logs?type=console&cursor=' + urllib.parse.quote('x y;'), adm)[0],
       'prioridade': call('GET', '/logs?type=console&priority=9', adm)[0],
       'periodo': call('GET', '/logs?' + urllib.parse.urlencode({'type': 'console', 'since': fim.isoformat(), 'until': ini.isoformat()}), adm)[0],
       'fonte': call('GET', '/logs?type=../../etc/shadow', adm)[0]}
check(G, 'entradas inválidas são recusadas (cursor, prioridade, período invertido, fonte)', all(v == 400 for v in res.values()), res)

# ---------------------------------------------------------------- RF-OPS-01
G = 'rf_ops_01'
k = 'rfops-' + secrets.token_hex(6)
st, a = call('POST', '/services/vsftpd/restart', adm, headers={'Idempotency-Key': k})
st2, b2 = call('POST', '/services/vsftpd/restart', adm, headers={'Idempotency-Key': k})
oid = a['operation']['id']
check(G, 'idempotência: mesma Idempotency-Key devolve a mesma operação sem reexecutar',
      st == st2 == 200 and b2.get('replay') is True and b2['operation']['id'] == oid and a.get('replay') is False,
      {'primeira': [st, a.get('replay'), oid], 'repeticao': [st2, b2.get('replay'), b2['operation']['id']]})
st, o = call('GET', f'/operations/{oid}', adm)
o = {'operation': (o or {}).get('operation', o)}
check(G, 'operação registrada com estado final e instantes (criação → início → fim)', st == 200 and o['operation']['state'] == 'succeeded',
      {k_: o['operation'].get(k_) for k_ in ('state', 'action', 'resourceId', 'actor', 'requestedAt', 'startedAt', 'finishedAt', 'durationMs') if k_ in o['operation']})
st, b = call('POST', '/services/vsftpd/start', adm, headers={'Idempotency-Key': k})
check(G, 'mesma Idempotency-Key em outra ação é recusada', st == 422, [st, b])

conc = None
for tentativa in range(5):
    out = []
    barrier = threading.Barrier(2)
    def disparar(chave):
        barrier.wait()
        out.append(call('POST', '/services/apache2/restart', adm, headers={'Idempotency-Key': chave}))
    th = [threading.Thread(target=disparar, args=('rfconc-' + secrets.token_hex(6),)) for _ in range(2)]
    [t.start() for t in th]; [t.join() for t in th]
    sts = sorted(s for s, _ in out)
    if sts == [200, 409]:
        conc = {'tentativa': tentativa + 1, 'status': sts, 'mensagem_409': next(b for s, b in out if s == 409).get('error')}
        break
    time.sleep(2)
check(G, 'concorrência: duas alterações simultâneas no mesmo serviço → uma executa, a outra recebe 409', conc is not None, conc or 'sem sobreposição em 5 tentativas')

# Resultado desconhecido: o backend é morto (SIGKILL) com a operação em execução; o systemd o reinicia (Restart=on-failure),
# a inicialização marca a operação como 'unknown' e a reconciliação consulta o estado real do serviço.
unk = None
for atraso in (0.25, 0.15, 0.08, 0.04):
    chave = 'rfunk-' + secrets.token_hex(6)
    resp = []
    th = threading.Thread(target=lambda: resp.append(call('POST', '/services/postfix/restart', adm, headers={'Idempotency-Key': chave}, timeout=30)))
    th.start(); time.sleep(atraso)
    subprocess.run(['sudo', '-S', '-p', '', 'systemctl', 'kill', '-s', 'KILL', 'console-n2'], input=SUDO_PW + '\n', text=True, capture_output=True)
    th.join()
    for _ in range(60):
        time.sleep(1)
        if call('GET', '/health')[0] == 200:
            break
    adm = login('teste-admin', ADMIN_PW)
    ops = call('GET', '/operations?limit=10', adm)[1]['operations']
    alvo = next((o for o in ops if o.get('resourceId') == 'postfix' and o.get('action') == 'restart'), None)
    if alvo and alvo['state'] == 'unknown':
        unk = {'atraso_s': atraso, 'resposta_ao_cliente': resp[0][0] if resp else None, 'operacao': alvo['id'], 'erro': alvo.get('error')}
        break
    time.sleep(3)
check(G, 'queda do backend durante a execução → operação fica “resultado desconhecido”', unk is not None, unk or 'a operação terminou antes da queda')
if unk:
    st, b = call('POST', '/services/postfix/restart', adm, headers={'Idempotency-Key': 'rfnova-' + secrets.token_hex(6)})
    check(G, 'nova alteração no recurso é bloqueada enquanto o resultado é desconhecido', st == 409, [st, b and b.get('error')])
    st, b = call('POST', f"/operations/{unk['operacao']}/reconcile", adm)
    b = {'operation': (b or {}).get('operation', b)}
    check(G, 'reconciliação consulta o estado real e conclui a operação', st == 200 and b['operation']['state'] in ('succeeded', 'failed'),
          [st, b and {k_: b['operation'].get(k_) for k_ in ('state', 'error', 'result')}])
    st, b = call('GET', '/services/postfix', adm)
    check(G, 'serviço ativo depois do teste', st == 200 and '"active"' in json.dumps(b), {k_: b.get(k_) for k_ in ('state', 'activeState', 'subState', 'health', 'status') if k_ in b})
st, b = call('POST', '/services/vsftpd/restart', op)
check(G, 'operador sem a permissão do serviço é recusado antes de registrar a operação', st == 403, [st, b and b.get('error')])

# ---------------------------------------------------------------- auditoria do período
try:
    st, a = call('GET', '/audit?' + urllib.parse.urlencode({'from': R['inicio'], 'username': 'teste-admin'}), adm)
    rows = next((v for v in a.values() if isinstance(v, list)), [])
    R['auditoria_resumo'] = sorted({(e.get('module'), e.get('action'), e.get('outcome')) for e in rows}, key=str)
    st, a = call('GET', '/audit?' + urllib.parse.urlencode({'from': R['inicio'], 'outcome': 'negado'}), adm)
    rows = next((v for v in a.values() if isinstance(v, list)), [])
    R['auditoria_negados'] = sorted({(e.get('actor_username') or e.get('attempted_username'), e.get('module'), e.get('action'), e.get('reason')) for e in rows}, key=str)
    for name in ('operador1', 'leitor1'):
        call('POST', '/auth/logout', {'operador1': op, 'leitor1': leit}[name])
    call('POST', '/auth/logout', adm)
except Exception as exc:
    R['auditoria_erro'] = repr(exc)
R['fim'] = now()
R['resumo'] = {g: f"{sum(c['aprovado'] for c in R[g])}/{len(R[g])}" for g in ('rf_usr_01', 'rf_log_01', 'rf_ops_01')}
print(json.dumps(R, ensure_ascii=False, indent=1, default=str))
