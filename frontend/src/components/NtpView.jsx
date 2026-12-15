import React, { useEffect, useRef, useState } from 'react';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend } from 'chart.js';
import { Line } from 'react-chartjs-2';
import { configRequest } from '../services/configRequest';
import api from '../services/api';
import { formatDateTime, formatTime } from '../utils/formatDate';
import { useConfirmAction } from './ConfirmActionDialog';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const RESTART_CONSEQUENCE = 'O arquivo será validado (chronyd -p) e versionado, e o Chrony será reiniciado no Debian; a sincronização reconverge em alguns minutos.';
const PANEL = 'space-y-3 rounded-xl border border-slate-700 bg-slate-800 p-4';
const BUTTON = 'rounded border border-slate-600 px-3 py-2 text-sm hover:bg-slate-700 disabled:opacity-50';
const INPUT = 'rounded border border-slate-600 bg-slate-900 px-3 py-2 text-sm';
const ACTIONS = [
  ['makestep', 'Forçar sincronização', 'O relógio do Debian pode saltar para frente ou para trás.'],
  ['burst', 'Acelerar amostras', 'O Chrony solicitará amostras em intervalos mais curtos.'],
  ['simulate_offline', 'Simular indisponibilidade', 'O Chrony colocará as fontes NTP offline. O daemon continuará em execução.'],
  ['recover_online', 'Recuperar sincronização', 'As fontes voltarão ao estado online e o Chrony tentará acelerar as amostras.']
];
const SOURCE_STATUS = { '*': 'Selecionada', '+': 'Combinada', '-': 'Não combinada', '?': 'Sem seleção', x: 'Inconsistente', '~': 'Variável' };
const PHASES = { baseline: 'Referência', offline: 'Indisponibilidade', recovery: 'Recuperação' };
const COLORS = { baseline: '#818cf8', offline: '#fbbf24', recovery: '#34d399' };
const OPERATIONS = { create: 'Inclusão', delete: 'Remoção', restore: 'Restauração' };
const monotonicTime = () => performance.now();

// Sub-rede CIDR contida em 192.168.100.0/24 (o auxiliar valida novamente no Debian).
function validSubnet(value) {
  const match = /^192\.168\.100\.(\d{1,3})\/(\d{1,2})$/.exec(value || '');
  if (!match) return false;
  const [octet, prefix] = [Number(match[1]), Number(match[2])];
  if (octet > 255 || prefix < 24 || prefix > 32) return false;
  return octet % 2 ** (32 - prefix) === 0;
}

function validHost(value, kind) {
  if (!/^[a-zA-Z0-9.-]{1,254}$/.test(value) || /\s/.test(value)) return false;
  const host = value.replace(/\.$/, '');
  const labels = host.split('.');
  if (/^[0-9.]+$/.test(host)) {
    return kind === 'server' && labels.length === 4
      && labels.every(label => /^(0|[1-9]\d{0,2})$/.test(label) && Number(label) <= 255);
  }
  return host.length <= 253 && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function message(error) {
  return error.response?.data?.error || 'Falha de comunicação. Atualize para conferir o estado do Chrony.';
}

function milliseconds(value) {
  return value == null ? '—' : `${value.toFixed(4)} ms`;
}

async function exportSamples(samples) {
  const rows = samples.map(row => [row.at, Number(row.elapsed), row.phase, row.offset, row.stratum, row.synchronized]);
  const { data } = await api.post('/ntp/export', { rows }, { responseType: 'text' });
  const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'experimento-ntp.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function NtpView({ userRole, can }) {
  const [data, setData] = useState(null);
  const [latest, setLatest] = useState(null);
  const [samples, setSamples] = useState([]);
  const [phase, setPhase] = useState('baseline');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [older, setOlder] = useState(false);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  // Dados desatualizados após 3 ciclos de 5 s sem coleta válida (seção 4, item 4, p.2).
  const [lastOkAt, setLastOkAt] = useState(() => Date.now());
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(id); }, []);
  const ntpStale = clock - lastOkAt > 15000;
  const [notice, setNotice] = useState('');
  const [kind, setKind] = useState('server');
  const [clientDirective, setClientDirective] = useState('allow');
  const [clientSubnet, setClientSubnet] = useState('');
  const [host, setHost] = useState('');
  const experiment = useRef({ start: null, recovery: null, previousReference: null });
  const canManage = userRole === 'admin';
  const permittedActions = ACTIONS.filter(([id]) => can(`ntp.${id}`));
  const busy = loading || working || older;
  const { confirm, dialog } = useConfirmAction();

  useEffect(() => {
    const controller = new AbortController();
    api.get('/ntp', { signal: controller.signal, timeout: 20000 })
      .then(({ data }) => { if (!controller.signal.aborted) setData(data); })
      .catch(err => { if (!controller.signal.aborted) setError(message(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function collect() {
      try {
        const { data } = await api.get('/ntp/telemetry', { signal: controller.signal, timeout: 12000 });
        if (controller.signal.aborted) return;
        setLatest(data);
        setLastOkAt(Date.now());
        setPollError(data.tracking ? '' : 'Tracking indisponível nesta coleta.');
        const now = monotonicTime();
        experiment.current.start ??= now;
        const { start, recovery, previousReference } = experiment.current;
        const selected = data.sources?.some(source => source.state === '^*');
        const synchronized = Boolean(data.tracking && selected && data.tracking.leapStatus !== 'Not synchronised'
          && data.tracking.stratum > 0 && data.tracking.stratum < 16);
        const freshReference = data.tracking?.referenceTimeUtc && data.tracking.referenceTimeUtc !== previousReference;
        const sample = {
          at: data.sampledAt,
          elapsed: ((now - start) / 1000).toFixed(2),
          phase,
          offset: data.tracking?.systemTimeMs ?? null,
          stratum: data.tracking?.stratum ?? null,
          synchronized,
          recoveryRun: recovery,
          recovery: phase === 'recovery' && recovery !== null && synchronized && freshReference ? (now - recovery) / 1000 : null
        };
        setSamples(previous => [...previous.slice(-719), sample]);
      } catch (err) {
        if (!controller.signal.aborted) setPollError(message(err));
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(collect, 5000);
      }
    }
    void collect();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [phase]);

  function reload() {
    setLoading(true);
    setError('');
    setRefresh(previous => previous + 1);
  }

  // confirmation: { action, target, consequence, danger } — mesmo diálogo de Serviços, VMs e Configurações.
  async function mutate(method, url, body, confirmation) {
    const authorized = url === '/ntp/action' ? can(`ntp.${body.action}`) : canManage;
    if (!authorized || busy) return;
    if (!(await confirm({ server: 'Debian-Server (192.168.100.10) · chrony.service', ...confirmation }))) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const send = url === '/ntp/action' ? options => api.request(options) : configRequest;
      const { data } = await send({ method, url, data: body, timeout: 155000 });
      if (data.action === 'simulate_offline') setPhase('offline');
      if (data.action === 'recover_online') {
        experiment.current.recovery = monotonicTime();
        experiment.current.previousReference = latest?.tracking?.referenceTimeUtc;
        setPhase('recovery');
      }
      setNotice(data.message || (data.id ? `Configuração aplicada. Operação #${data.id} registrada.` : 'Comando confirmado pelo Chrony.'));
      if (data.id) setHost('');
      reload();
    } catch (err) {
      setError(message(err));
    } finally {
      setWorking(false);
    }
  }

  async function earlier() {
    setOlder(true);
    setError('');
    try {
      const { data: page } = await api.get('/ntp', { params: { before: data.nextBefore }, timeout: 20000 });
      setData(previous => ({ ...previous, history: [...previous.history, ...page.history], nextBefore: page.nextBefore }));
    } catch (err) {
      setError(message(err));
    } finally {
      setOlder(false);
    }
  }

  const telemetry = latest || data;
  const tracking = telemetry?.tracking;
  const firstRecovery = samples.find(sample => sample.recoveryRun === samples.at(-1)?.recoveryRun && sample.recovery !== null);
  const chart = {
    labels: samples.map(sample => `${sample.elapsed} s`),
    datasets: [{
      label: 'Desvio do relógio (ms)', data: samples.map(sample => sample.offset),
      borderColor: '#818cf8', pointBackgroundColor: samples.map(sample => COLORS[sample.phase]),
      pointRadius: 3
    }]
  };

  return <div className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-bold">Sincronização NTP</h2>
      <button type="button" className={BUTTON} disabled={busy} onClick={reload}>Atualizar configuração e logs</button>
    </header>
    {loading && <p role="status">Consultando Chrony…</p>}
    {working && <p role="status">Executando operação no Debian…</p>}
    {notice && <p role="status" className="text-indigo-300">{notice}</p>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {ntpStale && <p role="status" aria-live="polite" className="text-amber-300">Dados desatualizados: sem telemetria válida há mais de 15 s (3 ciclos). Última coleta: {new Date(lastOkAt).toLocaleTimeString('pt-BR')}. Falta de resposta não significa Chrony parado.</p>}
    {pollError && <p role="alert" className="text-amber-300">{pollError}</p>}
    <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      {[
        ['Stratum', tracking?.stratum ?? '—'],
        ['Desvio do sistema', milliseconds(tracking?.systemTimeMs)],
        ['Desvio RMS', milliseconds(tracking?.rmsOffsetSeconds == null ? null : tracking.rmsOffsetSeconds * 1000)],
        ['Referência', tracking?.referenceId || '—'],
        ['Estado do Chrony', telemetry?.service || '—']
      ].map(([label, value]) => <div className={PANEL} key={label}>
        <dt className="text-xs text-slate-400">{label}</dt><dd className="break-words font-semibold">{value}</dd>
      </div>)}
    </dl>
    {tracking && <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
      <div><dt>Referência (UTC)</dt><dd>{tracking.referenceTimeUtc}</dd></div>
      <div><dt>Último desvio</dt><dd>{tracking.lastOffsetSeconds ?? '—'} s</dd></div>
      <div><dt>Frequência</dt><dd>{tracking.frequency}</dd></div>
      <div><dt>Atraso da raiz</dt><dd>{tracking.rootDelaySeconds ?? '—'} s</dd></div>
      <div><dt>Leap status</dt><dd>{tracking.leapStatus}</dd></div>
    </dl>}
    <section className={PANEL}>
      <h3 className="font-semibold">Experimento de convergência</h3>
      <p className="text-sm text-slate-300">Fase atual: {PHASES[phase]}. Coleta a cada 5 segundos após a resposta anterior.</p>
      {telemetry?.activity?.online != null && <p className="text-sm text-slate-300">
        Fontes online: {telemetry.activity.online} · offline: {telemetry.activity.offline ?? '—'} · em burst: {telemetry.activity.burst}
      </p>}
      <div className="h-64"><Line data={chart} options={{ maintainAspectRatio: false, spanGaps: false }} /></div>
      <div className="flex flex-wrap gap-3 text-sm">{Object.entries(PHASES).map(([key, label]) => {
        const values = samples.filter(row => row.phase === key && row.offset !== null).map(row => Math.abs(row.offset));
        return <span key={key} style={{ color: COLORS[key] }}>{label} · {values.length} amostras · maior desvio absoluto {milliseconds(values.length ? Math.max(...values) : null)}</span>;
      })}</div>
      {phase === 'recovery' && <p className="text-sm">{firstRecovery
        ? `Nova referência externa observada ${firstRecovery.recovery.toFixed(1)} s após a confirmação de recuperação.`
        : 'Aguardando uma nova referência externa selecionada.'}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BUTTON} disabled={!samples.length} onClick={() => exportSamples(samples).catch(() => setError('Falha ao exportar as amostras NTP.'))}>Exportar amostras CSV</button>
        {canManage && <button type="button" className={BUTTON} disabled={busy || phase === 'offline'} onClick={() => {
          experiment.current = { start: null, recovery: null, previousReference: null };
          setSamples([]);
          setPhase('baseline');
        }}>Limpar medições</button>}
      </div>
      {permittedActions.length > 0 && <div className="flex flex-wrap gap-2">{permittedActions.map(([id, label, consequence]) =>
        <button type="button" key={id} className={BUTTON} disabled={busy || telemetry?.service !== 'active'}
          onClick={() => void mutate('post', '/ntp/action', { action: id }, { action: label, target: id === 'makestep' ? 'Relógio do sistema do Debian' : 'Fontes externas do Chrony no Debian', consequence, danger: id === 'makestep' || id === 'simulate_offline' })}>{label}</button>
      )}</div>}
    </section>
    <section className={PANEL}>
      <h3 className="font-semibold">Fontes observadas pelo Chrony</h3>
      <p className="text-xs text-slate-400">Reach em octal, 377 indica oito respostas recentes. Última amostra em {telemetry?.sampledAt ? formatTime(telemetry.sampledAt) : '—'}.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm [&_td]:p-2 [&_th]:p-2">
        <thead><tr>{['Estado', 'Nome ou IP', 'Stratum', 'Poll', 'Reach', 'LastRx', 'Offset'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{telemetry?.sources?.map(source => <tr key={`${source.state[0]}:${source.name}`} className="border-t border-slate-700">
          <td>{source.state} {SOURCE_STATUS[source.state[1]]}</td><td>{source.name}</td><td>{source.stratum}</td>
          <td>{source.poll}</td><td className={source.reach === '0' ? 'text-red-300' : source.reach === '377' ? 'text-emerald-300' : 'text-amber-300'}>{source.reach}</td>
          <td>{source.lastRx}</td><td>{source.offset}</td>
        </tr>)}</tbody>
      </table></div>
      {!telemetry?.sources?.length && <p className="text-sm text-slate-400">{telemetry?.sources ? 'Nenhuma fonte observada.' : 'Consulta de fontes indisponível.'}</p>}
    </section>
    <section className={PANEL}>
      <h3 className="font-semibold">Clientes NTP observados</h3>
      <p className="text-xs text-slate-400">Os contadores mostram consultas recebidas. Para confirmar o relógio do Ubuntu, consulte o tracking no próprio cliente.</p>
      {data?.clients?.length ? <ul className="space-y-2 text-sm">{data.clients.map(client => (
        <li key={client.address}>{client.address} · {client.requests} consultas · {client.dropped} descartadas · última há {client.last}</li>
      ))}</ul> : <p className="text-sm text-slate-400">{data?.clients ? 'Nenhum cliente observado.' : 'Consulta de clientes indisponível.'}</p>}
    </section>
    <section className={PANEL}>
      <h3 className="font-semibold">Fontes em chrony.conf</h3>
      {data?.configuration?.error && <p role="alert" className="text-amber-300">{data.configuration.error}</p>}
      {data?.configuration?.sources?.length === 0 && <p className="text-sm text-slate-400">Nenhuma fonte no arquivo principal.</p>}
      {data?.configuration?.sources?.map((source, index) => <div key={`${source.kind}:${source.host}:${index}`} className="flex flex-wrap items-center gap-2 text-sm">
        <code>{source.kind} {source.host}</code>
        {canManage && source.editable && <button type="button" className={BUTTON} disabled={busy} onClick={() =>
          void mutate('delete', '/ntp/sources', { source: { kind: source.kind, host: source.host } }, { action: 'Remover fonte', target: `${source.kind} ${source.host}`, consequence: RESTART_CONSEQUENCE, danger: true })}>Remover</button>}
      </div>)}
      {canManage && data?.configuration?.sources && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        if (validHost(host, kind)) void mutate('post', '/ntp/sources', { source: { kind, host } }, { action: 'Adicionar fonte', target: `${kind} ${host}`, consequence: RESTART_CONSEQUENCE });
      }}>
        <label className="grid gap-1 text-xs">Tipo<select className={INPUT} value={kind} onChange={event => setKind(event.target.value)}><option>server</option><option>pool</option></select></label>
        <label className="grid gap-1 text-xs">Servidor ou pool<input className={INPUT} value={host} maxLength={254} onChange={event => setHost(event.target.value)} /></label>
        <button type="submit" className={BUTTON} disabled={busy || !validHost(host, kind)}>Adicionar fonte</button>
        {host && !validHost(host, kind) && <p className="w-full text-xs text-amber-300">Use um hostname válido ou IPv4 para server.</p>}
      </form>}
    </section>
    <section className={PANEL} aria-labelledby="ntp-clients-title">
      <h3 id="ntp-clients-title" className="font-semibold">Clientes NTP autorizados (allow/deny)</h3>
      <p className="text-xs text-slate-400">Regras do arquivo principal do Chrony, restritas à rede 192.168.100.0/24. Cada alteração é validada (chronyd -p), versionada e auditada; o efeito é observado nos contadores de clientes e no Ubuntu.</p>
      {data?.configuration?.clients?.length === 0 && <p className="text-sm text-slate-400">Nenhuma regra allow/deny no arquivo principal: o Chrony não atende clientes.</p>}
      {data?.configuration?.clients?.map((rule, index) => <div key={`${rule.directive}:${rule.subnet}:${index}`} className="flex flex-wrap items-center gap-2 text-sm">
        <code>{rule.directive} {rule.subnet}</code>
        {canManage && rule.editable && <button type="button" className={BUTTON} disabled={busy} onClick={() =>
          void mutate('delete', '/ntp/clients', { client: { directive: rule.directive, subnet: rule.subnet } }, { action: 'Remover regra de cliente', target: `${rule.directive} ${rule.subnet}`, consequence: `${RESTART_CONSEQUENCE} ${rule.directive === 'allow' ? 'Clientes dessa sub-rede podem deixar de receber hora do Debian.' : 'Clientes dessa sub-rede voltarão a ser atendidos se outra regra allow os cobrir.'}`, danger: rule.directive === 'allow' })}>Remover</button>}
      </div>)}
      {canManage && data?.configuration?.clients && <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        if (validSubnet(clientSubnet)) void mutate('post', '/ntp/clients', { client: { directive: clientDirective, subnet: clientSubnet } }, { action: 'Adicionar regra de cliente', target: `${clientDirective} ${clientSubnet}`, consequence: `${RESTART_CONSEQUENCE} ${clientDirective === 'deny' ? 'Clientes dessa sub-rede deixarão de receber hora do Debian.' : 'Clientes dessa sub-rede passarão a ser atendidos.'}`, danger: clientDirective === 'deny' });
      }}>
        <label className="grid gap-1 text-xs">Diretiva<select className={INPUT} value={clientDirective} onChange={event => setClientDirective(event.target.value)}><option>allow</option><option>deny</option></select></label>
        <label className="grid gap-1 text-xs">Sub-rede (CIDR)<input className={INPUT} value={clientSubnet} maxLength={18} placeholder="192.168.100.0/24" onChange={event => setClientSubnet(event.target.value)} /></label>
        <button type="submit" className={BUTTON} disabled={busy || !validSubnet(clientSubnet)}>Adicionar regra</button>
        {clientSubnet && !validSubnet(clientSubnet) && <p className="w-full text-xs text-amber-300">Use uma sub-rede contida em 192.168.100.0/24, por exemplo 192.168.100.20/32.</p>}
      </form>}
    </section>
    <details className={PANEL}><summary className="cursor-pointer font-semibold">Últimas 30 linhas do Chrony</summary>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{data?.logs?.join('\n') || 'Sem logs disponíveis.'}</pre>
    </details>
    <section className={PANEL}>
      <h3 className="font-semibold">Histórico da configuração</h3>
      {data?.history.length === 0 && <p className="text-sm text-slate-400">Nenhuma operação registrada.</p>}
      {data?.history.map(version => <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-2 text-sm">
        <span>#{version.id} · {OPERATIONS[version.operation]} · {version.created_by} · {formatDateTime(version.created_at.replace(' ', 'T') + 'Z')} · {version.status === 'applied' ? 'Aplicada' : ({ running: 'Em execução', unknown: 'Resultado desconhecido', failed: 'Falhou' })[version.status]}</span>
        {canManage && version.status === 'applied' && <button type="button" className={BUTTON} disabled={busy} onClick={() =>
          void mutate('post', `/ntp/restore/${version.id}`, null, { action: 'Restaurar configuração', target: `Estado anterior à operação #${version.id}`, consequence: RESTART_CONSEQUENCE, danger: true })}>Restaurar estado anterior</button>}
      </div>)}
      {data?.nextBefore && <button type="button" className={BUTTON} disabled={busy} onClick={() => void earlier()}>Carregar versões anteriores</button>}
    </section>
    {dialog}
  </div>;
}
