import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, LoaderCircle, RotateCw, Play, Square } from 'lucide-react';
import api from '../services/api';
import { configRequest } from '../services/configRequest';
import { startPolling } from '../services/polling';
import { formatDateTime } from '../utils/formatDate';
import { CONSEQUENCES, useConfirmAction } from './ConfirmActionDialog';
import { ServiceStateBadge } from './ServiceCards';
import ServiceConfigPanel from './ServiceConfigPanel';
import LogViewer from './LogViewer';

const SERVER = 'Debian-Server (192.168.100.10)';
const NAMES = { apache2: 'Apache (HTTP)', vsftpd: 'vsftpd (FTP)', postfix: 'Postfix (SMTP)', dovecot: 'Dovecot (IMAP)', ssh: 'OpenSSH' };
const CONFIGURABLE = ['vsftpd', 'postfix', 'dovecot', 'ssh'];
const LOG_TYPE = { apache2: 'apache2', vsftpd: 'ftp', postfix: 'postfix', dovecot: 'dovecot', ssh: 'ssh' };
const EXTRA_WARNING = {
  ssh: ' A recuperação NÃO depende do SSH: o console controla o serviço localmente (sudo restrito) e pode iniciá-lo de novo.',
  apache2: ' O console continua acessível (ele é servido pelo Node.js na porta 3443, não pelo Apache).'
};
const OP_STATE = {
  requested: ['◷ Solicitada', 'text-indigo-300'], running: ['⟳ Em execução', 'text-sky-300'],
  succeeded: ['● Concluída', 'text-emerald-300'], failed: ['✕ Falha', 'text-rose-300'], unknown: ['? Resultado desconhecido', 'text-amber-300']
};
const TABS = [['summary', 'Resumo'], ['operations', 'Operações'], ['config', 'Configurações'], ['logs', 'Logs']];
const BTN = 'inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-indigo-400';

function Tabs({ value, onChange, idPrefix }) {
  function onKeyDown(event) {
    const index = TABS.findIndex(([id]) => id === value);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = TABS[(next + TABS.length) % TABS.length][0];
    onChange(target);
    document.getElementById(`${idPrefix}-tab-${target}`)?.focus();
  }
  return (
    <div role="tablist" aria-label="Áreas do serviço" className="flex flex-wrap gap-1 border-b border-slate-700" onKeyDown={onKeyDown}>
      {TABS.map(([id, label]) => (
        <button key={id} id={`${idPrefix}-tab-${id}`} role="tab" type="button" aria-selected={value === id} aria-controls={`${idPrefix}-panel`}
          tabIndex={value === id ? 0 : -1} onClick={() => onChange(id)}
          className={`min-h-11 md:min-h-9 px-3 text-sm font-semibold border-b-2 focus-visible:outline-2 focus-visible:outline-indigo-400 ${value === id ? 'border-indigo-400 text-indigo-200' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function ServiceDetail({ name, summary, can, userRole, stale }) {
  const [tab, setTab] = useState('summary');
  const [detail, setDetail] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [pending, setPending] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const { confirm, dialog } = useConfirmAction();

  useEffect(() => startPolling(async (signal, headers) => (await api.get(`/services/${name}`, { signal, headers, timeout: 4900 })).data,
    setDetail, () => {}, () => {}), [name, refresh]);

  async function run(action, label) {
    const ok = await confirm({ server: SERVER, target: `${NAMES[name]} · unidade ${detail?.unit || `${name}.service`}`, action: `${label} ${NAMES[name]}`,
      consequence: CONSEQUENCES[action] + (action !== 'start' ? EXTRA_WARNING[name] || '' : ''), danger: action === 'stop' });
    if (!ok) return;
    setPending(action);
    setFeedback({ tone: 'info', text: `${label}: operação registrada, aguardando confirmação do estado real…` });
    try {
      const { data } = await configRequest({ method: 'post', url: `/services/${name}/${action}`, timeout: 130000 });
      setFeedback({ tone: 'ok', text: `${label} concluído e confirmado: ${data.activeState}/${data.subState} (operação ${data.operation.id}).` });
    } catch (err) {
      const op = err.response?.data?.operation;
      setFeedback({ tone: op?.state === 'unknown' ? 'warn' : 'error',
        text: `${err.response?.data?.error || 'Sem resposta do console; confira o estado antes de repetir.'}${op ? ` (operação ${op.id}: ${OP_STATE[op.state]?.[0]})` : ''}` });
    } finally {
      setPending(null);
      setRefresh(value => value + 1);
    }
  }

  async function reconcile(id) {
    try {
      const { data } = await api.post(`/operations/${id}/reconcile`);
      setFeedback({ tone: data.state === 'succeeded' ? 'ok' : 'warn', text: `Operação ${id} reconciliada: ${OP_STATE[data.state][0]}.` });
    } catch (err) {
      setFeedback({ tone: 'warn', text: err.response?.data?.error || 'Falha ao reconciliar.' });
    } finally {
      setRefresh(value => value + 1);
    }
  }

  const info = detail || summary;
  const active = info?.activeState;
  const actions = [['start', 'Iniciar', Play], ['restart', 'Reiniciar', RotateCw], ['stop', 'Parar', Square]]
    .filter(([action]) => can(`services.${name}.${action}`));
  const tone = { ok: 'border-emerald-500/40 text-emerald-200', info: 'border-indigo-500/40 text-indigo-200', warn: 'border-amber-500/40 text-amber-200', error: 'border-rose-500/40 text-rose-200' };

  return (
    <div className="space-y-4">
      {dialog}
      <Tabs value={tab} onChange={setTab} idPrefix={`svc-${name}`} />
      <div id={`svc-${name}-panel`} role="tabpanel" aria-labelledby={`svc-${name}-tab-${tab}`} className="space-y-3">
        {feedback && <p role="status" aria-live="polite" className={`rounded border p-3 text-sm ${tone[feedback.tone]}`}>{feedback.text}</p>}
        {tab === 'summary' && (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
            <div><dt className="text-xs text-slate-400">Servidor</dt><dd className="font-mono">{SERVER}</dd></div>
            <div><dt className="text-xs text-slate-400">Unidade / processo</dt><dd className="font-mono">{info?.unit} · PID {info?.mainPid ?? '—'}</dd></div>
            <div><dt className="text-xs text-slate-400">Estado operacional (systemd)</dt><dd><ServiceStateBadge state={info?.state} /> <span className="font-mono text-xs text-slate-400">{active}/{info?.subState}</span></dd></div>
            <div><dt className="text-xs text-slate-400">Saúde da aplicação</dt><dd>{info?.health ? `${info.health.healthy ? '● responde' : '✕ não responde'} · ${info.health.check} · ${info.health.latencyMs} ms` : '—'}
              {info?.health?.detail && <div className="font-mono text-[11px] text-slate-500 [overflow-wrap:anywhere]">{info.health.detail}</div>}</dd></div>
            <div><dt className="text-xs text-slate-400">Ativo desde</dt><dd className="font-mono text-xs">{info?.since || '—'}</dd></div>
            <div><dt className="text-xs text-slate-400">Coletado em</dt><dd className="font-mono text-xs">{formatDateTime(detail?.collectedAt)}</dd></div>
            <p className="sm:col-span-full text-xs text-slate-500">“Desconhecido” indica falta de resposta da consulta; não significa que o serviço esteja parado.</p>
          </dl>
        )}
        {tab === 'operations' && (
          <div className="space-y-3">
            {actions.length === 0 ? <p className="text-sm text-slate-400">Seu perfil não possui operações atribuídas para este serviço.</p> : (
              <div className="flex flex-wrap gap-2">
                {actions.map(([action, label, Icon]) => (
                  <button key={action} type="button" onClick={() => run(action, label)}
                    disabled={stale || Boolean(pending) || (active === 'active' && action === 'start') || (active === 'inactive' && action === 'stop')}
                    className={`${BUTTON_TONE[action]} ${BTN}`}>
                    {pending === action ? <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" /> : <Icon aria-hidden="true" className="size-3.5" />}{label}
                  </button>
                ))}
              </div>
            )}
            <h4 className="text-xs font-semibold uppercase text-slate-400">Últimas operações (persistidas)</h4>
            {!detail?.operations?.length ? <p className="text-xs text-slate-500">Nenhuma operação registrada.</p> : (
              <ul className="space-y-1.5 text-xs">
                {detail.operations.map(op => (
                  <li key={op.id} className="rounded border border-slate-700 bg-slate-900/60 p-2">
                    <span className={OP_STATE[op.state]?.[1]}>{OP_STATE[op.state]?.[0]}</span> · <strong>{op.action}</strong> por {op.actor} · {formatDateTime(op.requestedAt)}
                    {op.durationMs != null && ` · ${op.durationMs} ms`}
                    <div className="font-mono text-[10px] text-slate-500">id {op.id}{op.correlationId && ` · correlação ${op.correlationId}`}</div>
                    {op.error && <div className="text-rose-300">{op.error}</div>}
                    {op.state === 'unknown' && <button type="button" onClick={() => reconcile(op.id)} className={`${BTN} mt-1 border-amber-500/40 text-amber-200`}>Reconciliar com o estado real</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {tab === 'config' && (CONFIGURABLE.includes(name)
          ? <ServiceConfigPanel serviceName={name} userRole={userRole} />
          : <p className="text-sm text-slate-400">O Apache não possui parâmetro alterável autorizado pelo painel; a integração é verificada pela resposta HTTP e pelos arquivos publicados (aba Arquivos & FTP).</p>)}
        {tab === 'logs' && (userRole === 'leitor' && !['vsftpd'].includes(name)
          ? <p className="text-sm text-slate-400">Perfil leitor: logs disponíveis apenas para Apache (access.log) e FTP na página Logs do Servidor.</p>
          : <LogViewer fixedType={LOG_TYPE[name]} title={`Logs de ${NAMES[name]}`} />)}
      </div>
    </div>
  );
}

const BUTTON_TONE = { start: 'border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/10', restart: 'border-sky-500/40 text-sky-200 hover:bg-sky-500/10', stop: 'border-rose-500/40 text-rose-200 hover:bg-rose-500/10' };

export default function ServicesView({ can, userRole }) {
  const [services, setServices] = useState(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [lastOk, setLastOk] = useState(null);
  const [selected, setSelected] = useState('apache2');
  const accept = useCallback(data => { setServices(data.services); setError(''); setLastOk(data.collectedAt); }, []);
  useEffect(() => startPolling(async (signal, headers) => (await api.get('/services', { signal, headers, timeout: 4900 })).data,
    accept, err => setError(err.response?.data?.error || 'Sem resposta do console.'), setStale), [accept]);

  return (
    <section className="bg-slate-800 rounded-xl border border-slate-700 p-4 md:p-5 space-y-4">
      <header>
        <h2 className="text-lg md:text-xl font-bold text-slate-100">Gestão de Serviços</h2>
        <p className="font-mono text-xs text-slate-400">Servidor selecionado: {SERVER} · atualização a cada 5 s{lastOk && ` · última coleta ${formatDateTime(lastOk)}`}</p>
      </header>
      {stale && <p role="status" aria-live="polite" className="flex gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300">
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />Dados desatualizados: 3 ciclos sem resposta (15 s). As ações ficam bloqueadas até a próxima coleta válida; isso não indica que os serviços pararam.</p>}
      {error && !stale && <p role="alert" className="text-sm text-amber-300">{error}</p>}
      {!services ? <p role="status" className="text-sm text-slate-300">Carregando estado dos serviços…</p> : (
        <>
          <div role="radiogroup" aria-label="Serviço" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {services.map(service => (
              <button key={service.serviceName} type="button" role="radio" aria-checked={selected === service.serviceName}
                onClick={() => setSelected(service.serviceName)}
                className={`rounded-lg border p-3 text-left focus-visible:outline-2 focus-visible:outline-indigo-400 ${selected === service.serviceName ? 'border-indigo-400 bg-indigo-500/10' : 'border-slate-700 bg-slate-900/60 hover:border-slate-500'}`}>
                <div className="text-sm font-semibold text-slate-100">{NAMES[service.serviceName]}</div>
                <div className="mt-1"><ServiceStateBadge state={service.state} /></div>
                <div className="mt-1 text-[11px] text-slate-400">{service.health?.healthy ? '● aplicação responde' : '✕ aplicação não responde'}</div>
              </button>
            ))}
          </div>
          <ServiceDetail key={selected} name={selected} summary={services.find(s => s.serviceName === selected)} can={can} userRole={userRole} stale={stale} />
        </>
      )}
    </section>
  );
}
