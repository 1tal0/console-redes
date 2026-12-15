import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CirclePlus, Cpu, FlaskConical, History, KeyRound, ListTree, LoaderCircle, MemoryStick, Monitor, Play, Power, ScrollText, Trash2 } from 'lucide-react';
import api from '../services/api';
import { startPolling } from '../services/polling';
import { formatDateTime } from '../utils/formatDate';
import { CONSEQUENCES, useConfirmAction } from './ConfirmActionDialog';
import LabLogsPanel from './LabLogsPanel';

const PANEL = 'min-w-0 rounded-xl border border-slate-700 bg-slate-800 p-4 md:p-5';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400';
const INPUT = `min-h-11 w-full rounded border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-100 ${FOCUS}`;
const BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded border px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const ACTION = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 md:min-h-0 md:px-2 md:py-1 ${FOCUS}`;
const BADGE = 'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold';
const WARNING = 'flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300 [overflow-wrap:anywhere]';
const TABLE_SCROLL = `overflow-x-auto rounded-lg border border-slate-700 bg-slate-900/60 ${FOCUS}`;
const TABLE = 'w-full text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3';
const TABLE_HEAD = 'border-b border-slate-700 bg-slate-900/60 text-xs uppercase text-slate-400';

// Estados mínimos (8.3.1, item 8): texto + ícone + cor.
const STATE_VIEW = {
  REQUESTED: ['Solicitada', '◷', 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'],
  CREATING: ['Em criação', '⟳', 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'],
  STARTING: ['Iniciando', '⟳', 'border-sky-500/30 bg-sky-500/10 text-sky-300'],
  AVAILABLE: ['Disponível', '●', 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'],
  STOPPED: ['Desligada', '○', 'border-slate-500 bg-slate-800 text-slate-300'],
  DELETING: ['Em exclusão', '⟳', 'border-amber-500/30 bg-amber-500/10 text-amber-300'],
  DELETED: ['Excluída', '×', 'border-slate-600 bg-slate-800 text-slate-400'],
  FAILED: ['Falha', '✕', 'border-rose-500/30 bg-rose-500/10 text-rose-300'],
  UNKNOWN: ['Resultado desconhecido', '?', 'border-amber-500/30 bg-amber-500/10 text-amber-300']
};
const STEP_LABEL = { reserved: 'recursos reservados', cloning: 'clonando a base', configuring: 'aplicando identidade',
  starting: 'iniciando headless', probing: 'verificando o desktop (RDP)', acpi: 'aguardando desligamento ACPI',
  deleting: 'removendo do host', requested: 'na fila', done: 'concluída' };
const CLOSURE = { MANUAL: 'Excluída pelo usuário', TTL: 'Validade expirada', CANCELLED: 'Solicitação cancelada', EXTERNO: 'Removida fora do console', UNKNOWN: 'Motivo não registrado' };

function StateBadge({ state }) {
  const [label, icon, tone] = STATE_VIEW[state] || [state, '?', 'border-slate-600 text-slate-300'];
  return <span className={`${BADGE} ${tone}`}><span aria-hidden="true">{icon}</span>{label}</span>;
}

function newRequestId() {
  return (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '');
}

function errorText(error) {
  return error.response?.data?.error || (error.response ? `HTTP ${error.response.status}` : 'Sem comunicação com o console.');
}

function HistoryPanel({ history, error }) {
  return (
    <section className={PANEL} aria-labelledby="lab-history-title">
      <h3 id="lab-history-title" className="mb-3 text-sm font-bold text-slate-200 md:text-base">Histórico de instâncias</h3>
      {error ? <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{error}</p>
        : !history ? <p role="status" className="text-sm text-slate-300">Carregando histórico…</p>
        : history.length === 0 ? <p className="text-sm text-slate-400">Nenhuma solicitação registrada.</p>
        : (
          <div className={TABLE_SCROLL} role="region" aria-labelledby="lab-history-title" tabIndex={0}>
            <table className={TABLE}>
              <thead className={TABLE_HEAD}><tr>
                {['Instância', 'Proprietário', 'Perfil', 'Situação', 'Solicitada', 'Prontidão', 'Encerramento'].map(label => <th key={label} scope="col">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-700/70 text-slate-300">
                {history.map(vm => (
                  <tr key={vm.id} className="align-top">
                    <th scope="row" className="font-mono text-xs text-slate-100">{vm.name}<div className="text-slate-500">{vm.uuid || 'sem UUID'}</div></th>
                    <td>{vm.owner}</td>
                    <td>{vm.profileId}<div className="text-xs text-slate-400">{vm.assigned.vcpu} vCPU · {vm.assigned.ramMb} MiB</div></td>
                    <td><StateBadge state={vm.state} />{vm.error && <p className="mt-1 text-xs text-rose-300">{vm.error}</p>}</td>
                    <td className="whitespace-nowrap">{formatDateTime(vm.createdAt)}</td>
                    <td>{vm.readySeconds != null ? `${vm.readySeconds} s` : '—'}</td>
                    <td className="whitespace-nowrap">{vm.deletedAt ? formatDateTime(vm.deletedAt) : '—'}
                      {vm.closureType && <div className="text-xs text-slate-400">{CLOSURE[vm.closureType] || vm.closureType} · {vm.closedBy === 'SYSTEM' ? 'Sistema' : vm.closedBy}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

export default function LabView({ userRole, can, userId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [lastOk, setLastOk] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [profileId, setProfileId] = useState('micro');
  const [ownerId, setOwnerId] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(120);
  const [users, setUsers] = useState([]);
  const [section, setSection] = useState('active');
  const [logFilter, setLogFilter] = useState({});
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pending, setPending] = useState({});
  const [connection, setConnection] = useState(null);
  const [transitions, setTransitions] = useState(null);
  const requestIdRef = useRef(newRequestId());
  const { confirm, dialog } = useConfirmAction();
  const isAdmin = userRole === 'admin';

  const accept = useCallback(result => { setData(result); setError(''); setLastOk(new Date()); }, []);
  useEffect(() => startPolling(
    async (signal, headers) => (await api.get('/lab/overview', { signal, headers, timeout: 4900 })).data,
    accept, err => setError(errorText(err)), setStale
  ), [accept]);

  useEffect(() => startPolling(
    async (signal, headers) => (await api.get('/lab/metrics', { signal, headers, timeout: 4900 })).data,
    setMetrics, () => {}, () => {}
  ), []);

  useEffect(() => {
    if (!isAdmin) return;
    api.get('/users').then(({ data: rows }) => setUsers((rows.users || rows || []).filter(u => u.role !== 'leitor'))).catch(() => {});
  }, [isAdmin]);

  useEffect(() => {
    if (section !== 'history') return undefined;
    return startPolling(async (signal, headers) => (await api.get('/lab/history', { signal, headers, timeout: 4900 })).data.instances,
      rows => { setHistory(rows); setHistoryError(''); }, err => setHistoryError(errorText(err)), () => {});
  }, [section]);

  async function handleProvision(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFeedback('');
    try {
      // O requestId só muda após resposta: repetir o clique reaproveita a mesma solicitação.
      const body = { profileId, ttlMinutes: Number(ttlMinutes), requestId: requestIdRef.current };
      if (isAdmin && ownerId) body.ownerId = Number(ownerId);
      const res = await api.post('/lab/instances', body, { timeout: 15000 });
      setFeedback(res.data.replay
        ? `Solicitação já registrada: ${res.data.instance.name}. Nenhuma VM nova foi criada.`
        : `Solicitação registrada: ${res.data.instance.name}. Tarefa ${res.data.instance.task?.operationId}.`);
      requestIdRef.current = newRequestId();
    } catch (err) {
      if (err.response) requestIdRef.current = newRequestId();
      setFeedback(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function runAction(vm, type) {
    const meta = {
      start: ['Ligar VM', CONSEQUENCES.vmStart, false, 'post', `/lab/instances/${vm.id}/start`],
      stop: ['Desligar VM', CONSEQUENCES.vmStop, false, 'post', `/lab/instances/${vm.id}/stop`],
      delete: ['Excluir VM', CONSEQUENCES.vmDelete, true, 'delete', `/lab/instances/${vm.id}`]
    }[type];
    const ok = await confirm({ server: `Host físico (VirtualBox) via vdi-agent`, target: `${vm.name} · UUID ${vm.uuid || 'ainda não criado'} · dono ${vm.owner}`,
      action: meta[0], consequence: meta[1], danger: meta[2] });
    if (!ok) return;
    setPending(current => ({ ...current, [vm.id]: type }));
    try {
      const res = await api.request({ method: meta[3], url: meta[4], timeout: 15000 });
      setFeedback(`${meta[0]}: tarefa ${res.data.task?.operationId || ''} registrada. Acompanhe o estado na tabela; o sucesso só aparece após confirmação no host.`);
    } catch (err) {
      setFeedback(`${vm.name}: ${errorText(err)}`);
    } finally {
      setPending(current => { const next = { ...current }; delete next[vm.id]; return next; });
    }
  }

  async function showConnection(vm) {
    try {
      setConnection({ vm, data: (await api.get(`/lab/instances/${vm.id}/connection`)).data });
    } catch (err) {
      setFeedback(errorText(err));
    }
  }

  async function showTransitions(vm) {
    try {
      setTransitions({ vm, rows: (await api.get(`/lab/instances/${vm.id}/transitions`)).data.transitions });
    } catch (err) {
      setFeedback(errorText(err));
    }
  }

  const capacity = data?.capacity || {};
  const quota = data?.quota || {};
  const host = data?.host;
  const instances = data?.instances || [];
  const measuredById = new Map((metrics?.instances || []).map(item => [item.id, item.measured]));
  const agent = data?.agent;

  return (
    <div className="min-w-0 space-y-6 text-slate-100">
      {dialog}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold md:text-xl">
            <FlaskConical aria-hidden="true" className="size-5 shrink-0 text-indigo-400" />Laboratório Virtual sob Demanda
          </h2>
          <p className="mt-1 font-mono text-xs text-slate-400">
            Imagem {data?.catalog?.images?.[0]?.id || '—'} v{data?.catalog?.images?.[0]?.version || '—'} · snapshot {data?.catalog?.images?.[0]?.snapshot || '—'} · atualização a cada 5 s
            {lastOk && ` · última coleta ${formatDateTime(lastOk)}`}
          </p>
        </div>
        <span role="status" className={`${BADGE} ${agent?.online ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : agent?.online === false ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : 'border-slate-600 text-slate-300'}`}>
          {agent?.online ? '● Agente disponível' : agent?.online === false ? `✕ Agente indisponível desde ${formatDateTime(agent.since)}` : '◷ Consultando agente'}
        </span>
      </header>

      {stale && (
        <p role="status" aria-live="polite" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          Dados desatualizados: sem resposta do console há mais de 3 ciclos (15 s). Última coleta válida: {formatDateTime(lastOk)}. Os estados exibidos podem não refletir o host.
        </p>
      )}
      {error && !stale && <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{error}</p>}
      {agent?.online === false && <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
        Sem comunicação com o agente ({agent.error}). Isso não significa que as VMs estejam paradas; tarefas aguardam a reconexão.</p>}

      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [Monitor, 'Instâncias (laboratório)', `${capacity.usedVms ?? 0} / ${capacity.maxVms ?? '—'}`, 'Limite global de VMs criadas (inclui desligadas)'],
          [Cpu, 'vCPU reservadas', `${capacity.usedVcpu ?? 0} / ${capacity.maxVcpu ?? '—'}`, `Host: ${host?.cpus ?? '—'} CPUs lógicas · medido ${metrics?.host?.cpuPercent ?? '—'}%`],
          [MemoryStick, 'Memória reservada', `${capacity.usedRamMb ?? 0} / ${capacity.maxRamMb ?? '—'} MiB`, `Host livre medido: ${host?.freeMemoryMb ?? '—'} MiB de ${host?.totalMemoryMb ?? '—'} · disco livre ${host?.freeDiskGb ?? '—'} GB`],
          [KeyRound, 'Minha cota', `${quota.usedVms ?? 0}/${quota.maxVms ?? '—'} VM · ${quota.usedVcpu ?? 0}/${quota.maxVcpu ?? '—'} vCPU`, `${quota.usedRamMb ?? 0}/${quota.maxRamMb ?? '—'} MiB`]
        ].map(([Icon, label, value, detail]) => (
          <div key={label} className={PANEL}>
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400"><Icon aria-hidden="true" className="size-4 text-indigo-400" />{label}</dt>
            <dd className="mt-2"><div className="text-xl font-extrabold tabular-nums md:text-2xl">{value}</div>
              <div className="mt-1 text-xs text-slate-400 [overflow-wrap:anywhere]">{detail}</div></dd>
          </div>
        ))}
      </dl>
      {metrics?.source && <p className="text-xs text-slate-500">Fonte das medições: {metrics.source}; intervalo {metrics.intervalSeconds} s; coleta {formatDateTime(metrics.collectedAt)}. Valores “reservados” são atribuições do console; “medidos” vêm do host.</p>}

      <nav aria-label="Seções do Laboratório" className="flex flex-wrap gap-2">
        {[['active', 'Instâncias', Monitor], ['history', 'Histórico', History], ['logs', 'Logs', ScrollText]].map(([id, label, Icon]) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => { if (id === 'logs') setLogFilter({}); setSection(id); }}
            className={`${BUTTON} ${section === id ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' : 'border-slate-600 text-slate-300 hover:bg-slate-700'}`}>
            <Icon aria-hidden="true" className="size-4" />{label}
          </button>
        ))}
      </nav>

      {feedback && <div role="status" aria-live="polite" className="rounded border border-indigo-500/40 bg-indigo-500/10 p-3 text-sm text-indigo-200 [overflow-wrap:anywhere]">{feedback}</div>}

      {section === 'history' && <HistoryPanel history={history} error={historyError} />}
      {section === 'logs' && <LabLogsPanel initialFilter={logFilter} />}

      <section hidden={section !== 'active'} className="space-y-6" aria-label="Instâncias">
        {can('lab.provision') && (
          <form onSubmit={handleProvision} className={`${PANEL} grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4`}>
            <h3 className="text-sm font-bold sm:col-span-full md:text-base">Solicitar desktop</h3>
            <div>
              <label htmlFor="lab-profile" className="mb-1 block text-xs text-slate-300">Perfil de recursos</label>
              <select id="lab-profile" value={profileId} onChange={e => setProfileId(e.target.value)} className={INPUT}>
                {(data?.profiles || []).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
            {isAdmin ? (
              <div>
                <label htmlFor="lab-owner" className="mb-1 block text-xs text-slate-300">Proprietário</label>
                <select id="lab-owner" value={ownerId} onChange={e => setOwnerId(e.target.value)} className={INPUT}>
                  <option value="">Eu mesmo</option>
                  {users.filter(u => u.id !== userId).map(u => <option key={u.id} value={u.id}>{u.username} ({u.role})</option>)}
                </select>
              </div>
            ) : <p className="self-end text-xs text-slate-400">Proprietário: você (a instância fica restrita à sua conta).</p>}
            <div>
              <label htmlFor="lab-ttl" className="mb-1 block text-xs text-slate-300">Validade (minutos)</label>
              <input id="lab-ttl" type="number" min="15" max="480" required value={ttlMinutes} onChange={e => setTtlMinutes(e.target.value)} className={INPUT} />
            </div>
            <div className="flex items-end">
              <button type="submit" disabled={submitting || !data} className={`${BUTTON} w-full border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500`}>
                {submitting ? <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : <CirclePlus aria-hidden="true" className="size-4" />}Solicitar VM
              </button>
            </div>
            <p className="text-xs text-slate-400 sm:col-span-full">
              Política de dados: desktop <strong>descartável</strong>. Arquivos ficam no disco da VM e são apagados na exclusão ou ao fim da validade
              (aviso a partir de {data?.policy?.ttlWarnMinutes ?? 15} min antes). Sair do painel não apaga a VM. Salve seu trabalho fora da VM.
            </p>
          </form>
        )}

        <section className={PANEL} aria-labelledby="lab-instances-title">
          <h3 id="lab-instances-title" className="mb-3 text-sm font-bold md:text-base">Instâncias {isAdmin ? '(todas)' : '(suas)'}</h3>
          {!data && !error ? <p role="status" className="text-sm text-slate-300">Carregando instâncias…</p>
            : instances.length === 0 ? <p className="text-sm text-slate-400">Nenhuma instância ativa.</p>
            : (
              <div className={TABLE_SCROLL} role="region" aria-labelledby="lab-instances-title" tabIndex={0}>
                <table className={TABLE}>
                  <thead className={TABLE_HEAD}><tr>
                    {['Instância', 'Proprietário', 'Atribuído × medido', 'Estado e tarefa', 'Acesso remoto', 'Validade', 'Ações'].map(l => <th key={l} scope="col">{l}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-700/70 text-slate-300">
                    {instances.map(vm => {
                      const m = measuredById.get(vm.id);
                      const busy = Boolean(pending[vm.id]) || ['requested', 'running', 'unknown'].includes(vm.task?.state);
                      return (
                        <tr key={vm.id} className="align-top">
                          <th scope="row" className="font-mono text-xs text-slate-100">{vm.name}
                            <div className="text-slate-500">UUID {vm.uuid || '—'}</div><div className="text-slate-500">{vm.hostname}</div></th>
                          <td>{vm.owner}</td>
                          <td className="text-xs">
                            <div>Atribuído: {vm.assigned.vcpu} vCPU · {vm.assigned.ramMb} MiB</div>
                            <div className="text-slate-400">Medido: CPU {m?.guestCpuPercent ?? m?.hostCpuPercent ?? '—'}% · RAM {m?.guestRamUsedMb ?? m?.processRamMb ?? '—'} MiB</div>
                          </td>
                          <td>
                            <StateBadge state={vm.state} />
                            {vm.task && <div className="mt-1 text-xs text-slate-400">Tarefa {vm.task.type}: {STEP_LABEL[vm.task.step] || vm.task.step} ({vm.task.state})</div>}
                            {vm.waitingReason && <div className="mt-1 text-xs text-amber-300">{vm.waitingReason}</div>}
                            {vm.error && <div className="mt-1 text-xs text-rose-300">{vm.error}</div>}
                          </td>
                          <td className="text-xs">
                            {vm.state === 'AVAILABLE' && vm.rdpReady ? (
                              <button type="button" onClick={() => showConnection(vm)} className={`${ACTION} border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10`}>
                                <KeyRound aria-hidden="true" className="size-3.5" />Dados de conexão
                              </button>
                            ) : <span className="text-slate-400">{vm.ip ? `${vm.ip}: aguardando RDP` : 'Indisponível até a prontidão'}</span>}
                            {vm.readySeconds != null && <div className="mt-1 text-slate-500">Pronto em {vm.readySeconds} s</div>}
                          </td>
                          <td className="whitespace-nowrap text-xs">
                            {vm.expiresAt ? formatDateTime(vm.expiresAt) : '—'}
                            {vm.expiringSoon && <div role="status" className="mt-1 font-semibold text-amber-300">⚠ Expira em breve: salve seus arquivos</div>}
                          </td>
                          <td>
                            <div className="flex flex-wrap gap-1.5">
                              {can('lab.power') && vm.state === 'STOPPED' && (
                                <button type="button" disabled={busy} onClick={() => runAction(vm, 'start')} className={`${ACTION} border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10`}>
                                  <Play aria-hidden="true" className="size-3.5" />Ligar</button>)}
                              {can('lab.power') && ['AVAILABLE', 'STARTING'].includes(vm.state) && (
                                <button type="button" disabled={busy} onClick={() => runAction(vm, 'stop')} className={`${ACTION} border-amber-500/40 text-amber-300 hover:bg-amber-500/10`}>
                                  <Power aria-hidden="true" className="size-3.5" />Desligar</button>)}
                              {can('lab.delete') && !['DELETING', 'DELETED'].includes(vm.state) && (
                                <button type="button" disabled={busy && vm.state !== 'REQUESTED'} onClick={() => runAction(vm, 'delete')} className={`${ACTION} border-rose-500/40 text-rose-300 hover:bg-rose-500/10`}>
                                  <Trash2 aria-hidden="true" className="size-3.5" />{vm.state === 'REQUESTED' ? 'Cancelar' : 'Excluir'}</button>)}
                              <button type="button" onClick={() => showTransitions(vm)} className={`${ACTION} border-slate-600 text-slate-300 hover:bg-slate-700`}>
                                <ListTree aria-hidden="true" className="size-3.5" />Transições</button>
                              <button type="button" onClick={() => { setLogFilter(vm.task?.operationId ? { operationId: vm.task.operationId } : { vm: vm.name }); setSection('logs'); }}
                                aria-label={`Logs do agente de ${vm.name}${vm.task?.operationId ? ' (tarefa atual)' : ''}`}
                                className={`${ACTION} border-slate-600 text-slate-300 hover:bg-slate-700`}>
                                <ScrollText aria-hidden="true" className="size-3.5" />Logs</button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </section>
      </section>

      {connection && (
        <section className={PANEL} aria-labelledby="lab-conn-title">
          <h3 id="lab-conn-title" className="text-sm font-bold">Acesso remoto · {connection.vm.name}</h3>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slate-400">Cliente</dt><dd>RDP (Remmina ou xfreerdp no Ubuntu)</dd></div>
            <div><dt className="text-xs text-slate-400">Endereço</dt><dd className="font-mono">{connection.data.host}:{connection.data.port}</dd></div>
            <div><dt className="text-xs text-slate-400">Usuário</dt><dd className="font-mono">{connection.data.username}</dd></div>
            <div><dt className="text-xs text-slate-400">Senha da instância</dt><dd className="font-mono">{connection.data.password}</dd></div>
          </dl>
          <p className="mt-2 font-mono text-xs text-slate-400">xfreerdp /v:{connection.data.host} /u:{connection.data.username} /cert:ignore</p>
          <button type="button" onClick={() => setConnection(null)} className={`${BUTTON} mt-3 border-slate-600 text-slate-300 hover:bg-slate-700`}>Ocultar</button>
        </section>
      )}

      {transitions && (
        <section className={PANEL} aria-labelledby="lab-tr-title">
          <h3 id="lab-tr-title" className="text-sm font-bold">Transições · {transitions.vm.name}</h3>
          <ol className="mt-3 space-y-1 text-xs">
            {transitions.rows.map((row, index) => (
              <li key={index} className="[overflow-wrap:anywhere]">
                <span className="font-mono text-slate-400">{formatDateTime(row.at)}</span> · {STATE_VIEW[row.from_state]?.[0] || 'início'} → <strong>{STATE_VIEW[row.to_state]?.[0] || row.to_state}</strong>
                {row.reason && <span className="text-slate-400"> · {row.reason}</span>} <span className="text-slate-500">({row.actor})</span>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setTransitions(null)} className={`${BUTTON} mt-3 border-slate-600 text-slate-300 hover:bg-slate-700`}>Fechar</button>
        </section>
      )}
    </div>
  );
}
