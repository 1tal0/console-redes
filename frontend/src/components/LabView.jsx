import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CirclePlus, Cpu, FlaskConical, History, LoaderCircle, MemoryStick, Monitor, Power, Trash2 } from 'lucide-react';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';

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
const STATE_TONE = {
  RUNNING: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  QUEUED: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
  PROVISIONING: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
  FAILED: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};
const NEUTRAL_TONE = 'border-slate-600 bg-slate-800 text-slate-300';

const HISTORY_STATUS = {
  MANUAL: 'Excluída manualmente',
  TTL: 'Expirada por TTL',
  CANCELLED: 'Solicitação cancelada',
  UNKNOWN: 'Excluída (motivo não registrado)',
};

function historyStatus(vm) {
  if (vm.closureType) return HISTORY_STATUS[vm.closureType] ?? HISTORY_STATUS.UNKNOWN;
  if (vm.state === 'FAILED') return 'Falha no provisionamento';
  if (vm.provisionedAt || ['RUNNING', 'STOPPED'].includes(vm.state)) return 'Criada';
  return vm.state === 'PROVISIONING' ? 'Provisionando' : 'Registrada na fila';
}

function HistoryPanel({ history, error }) {
  return (
    <section className={PANEL} aria-labelledby="lab-history-title">
      <h3 id="lab-history-title" className="mb-3 text-sm font-bold text-slate-200 md:text-base">Histórico de instâncias</h3>
      {error ? (
        <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{error}</p>
      ) : !history ? (
        <p role="status" className="flex items-center gap-2 text-sm text-slate-300">
          <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />Carregando histórico…
        </p>
      ) : history.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhuma solicitação de VM registrada.</p>
      ) : (
        <div className={TABLE_SCROLL} role="region" aria-labelledby="lab-history-title" tabIndex={0}>
          <table className={TABLE}>
            <thead className={TABLE_HEAD}>
              <tr>
                {['Instância', 'Responsável', 'Perfil e recursos', 'Situação', 'Registro e provisionamento', 'Expiração prevista', 'Encerramento'].map(label => (
                  <th key={label} scope="col">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/70 text-slate-300">
              {history.map(vm => (
                <tr key={vm.id} className="align-top hover:bg-slate-800/70">
                  <th scope="row" className="font-mono text-xs text-slate-100">{vm.instanceName}</th>
                  <td>{vm.ownerUsername}</td>
                  <td>
                    {vm.profileId}
                    <div className="text-xs text-slate-400">{vm.cpus} vCPU · {vm.memoryMb} MB</div>
                  </td>
                  <td>
                    {historyStatus(vm)}
                    {vm.error && <p className="text-xs text-rose-300">{vm.error}</p>}
                  </td>
                  <td className="whitespace-nowrap">
                    {formatDateTime(vm.createdAt)}
                    {vm.provisionedAt && <div className="text-xs text-slate-400">Criada em {formatDateTime(vm.provisionedAt)}</div>}
                  </td>
                  <td className="whitespace-nowrap">{formatDateTime(vm.expiresAt)}</td>
                  <td className="whitespace-nowrap">
                    {formatDateTime(vm.closedAt)}
                    {vm.closedBy && <div className="text-xs text-slate-400">{vm.closedBy === 'SYSTEM' ? 'Sistema' : vm.closedBy}</div>}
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

export default function LabView() {
  const [data, setData] = useState(null);
  const [profileId, setProfileId] = useState('micro');
  const [ownerUsername, setOwnerUsername] = useState('aluno');
  const [ttlMinutes, setTtlMinutes] = useState(60);
  const [section, setSection] = useState('active');
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const provisionPending = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(new Map());
  const [pendingActions, setPendingActions] = useState(() => new Map());
  const [feedback, setFeedback] = useState('');
  const [overviewError, setOverviewError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer;

    async function fetchOverview() {
      try {
        const { data } = await api.get('/lab/overview', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setData(data);
          setOverviewError('');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setOverviewError(err.response?.data?.error || err.message);
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(fetchOverview, 5000);
      }
    }

    void fetchOverview();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (section !== 'history') return;
    const controller = new AbortController();
    let timer;

    async function fetchHistory() {
      try {
        const { data } = await api.get('/lab/history', { signal: controller.signal });
        if (!controller.signal.aborted) {
          setHistory(data.instances);
          setHistoryError('');
        }
      } catch (error) {
        if (!controller.signal.aborted) setHistoryError(error.response?.data?.error || error.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(fetchHistory, 5000);
      }
    }

    void fetchHistory();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [section, refresh]);

  async function handleProvision(e) {
    e.preventDefault();
    if (provisionPending.current) return;
    provisionPending.current = true;
    setSubmitting(true);
    setFeedback('');
    try {
      const res = await api.post('/lab/provision', {
        profileId,
        ownerUsername,
        ttlMinutes: Number(ttlMinutes),
      });
      setFeedback(`Solicitação registrada: ${res.data.instanceName} (${res.data.state})`);
      setRefresh(value => value + 1);
    } catch (err) {
      setFeedback(err.response?.data?.error || err.message);
    } finally {
      provisionPending.current = false;
      setSubmitting(false);
    }
  }

  async function runVmAction(name, action) {
    if (pending.current.has(name)) return;
    if (action === 'delete' && !window.confirm(`Excluir ${name}?`)) return;
    pending.current.set(name, action);
    setPendingActions(new Map(pending.current));
    setFeedback('');

    const url = `/lab/vms/${encodeURIComponent(name)}`;
    const options = { timeout: 50000 };
    try {
      if (action === 'delete') {
        await api.delete(url, options);
        setFeedback(`Instância removida: ${name}`);
      } else {
        await api.post(`${url}/power`, { action }, options);
        setFeedback(`Comando de energia enviado para ${name}.`);
      }
    } catch (error) {
      setFeedback(`${name}: ${error.response?.data?.error || error.message}`);
    } finally {
      setRefresh(value => value + 1);
      pending.current.delete(name);
      setPendingActions(new Map(pending.current));
    }
  }

  const quotas = data?.quotas || {};
  const instances = data?.instances || [];
  const checkingAgent = !data && !overviewError;
  const agentTone = checkingAgent ? NEUTRAL_TONE : data?.agentOnline ? STATE_TONE.RUNNING : STATE_TONE.FAILED;
  const metrics = [
    { icon: Monitor, label: 'VMs ativas / cota', value: `${quotas.activeCount ?? 0} / ${quotas.maxActiveVms ?? 3}`, detail: `Na fila: ${data?.queue?.length ?? 0}` },
    { icon: MemoryStick, label: 'Memória reservada', value: `${quotas.usedRamMb ?? 0} / ${quotas.maxRamMb ?? 4096} MB`, detail: `Host livre: ${data?.inventory?.host?.freeMemoryMb ?? '—'} MB` },
    { icon: Cpu, label: 'vCPUs alocadas', value: `${quotas.usedCpus ?? 0} / ${quotas.maxCpus ?? 4}`, detail: `VirtualBox: ${data?.inventory?.host?.vboxVersion || '—'}` },
  ];

  return (
    <div className="min-w-0 space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-100 md:text-xl">
            <FlaskConical aria-hidden="true" className="size-5 shrink-0 text-indigo-400" />
            Laboratório Virtual sob Demanda
          </h2>
          <p className="mt-1 font-mono text-xs text-slate-400">
            Clonagem a partir de BASE-LINUX-v1 via vdi-agent
          </p>
        </div>
        <span role="status" className={`${BADGE} ${agentTone} shrink-0 self-start uppercase sm:self-auto`}>
          {checkingAgent
            ? <LoaderCircle aria-hidden="true" className="size-3.5 motion-safe:animate-spin" />
            : <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
          {checkingAgent ? 'Consultando agente' : data?.agentOnline ? 'Agente conectado' : 'Agente indisponível'}
        </span>
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        {metrics.map(({ icon: Icon, label, value, detail }) => (
          <div key={label} className={PANEL}>
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-indigo-400" />{label}
            </dt>
            <dd className="mt-2">
              <div className="text-2xl font-extrabold tabular-nums md:text-3xl">{value}</div>
              <div className="mt-1 text-xs text-slate-400 [overflow-wrap:anywhere]">{detail}</div>
            </dd>
          </div>
        ))}
      </dl>

      <nav aria-label="Seções do Laboratório" className="flex flex-wrap gap-2">
        {[['active', 'Instâncias Ativas', Monitor], ['history', 'Histórico', History]].map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={`${BUTTON} ${section === id
              ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
              : 'border-slate-600 text-slate-300 hover:bg-slate-700'}`}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {label}
          </button>
        ))}
      </nav>

      {overviewError && (
        <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{overviewError}</p>
      )}

      {feedback && (
        <div role="status" className="rounded border border-indigo-500/40 bg-indigo-500/10 p-3 text-sm text-indigo-200 [overflow-wrap:anywhere]">
          {feedback}
        </div>
      )}

      {section === 'history' && <HistoryPanel history={history} error={historyError} />}

      <section hidden={section !== 'active'} className="space-y-6" aria-label="Instâncias Ativas">
        <form
          onSubmit={handleProvision}
          className={`${PANEL} grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)_auto]`}
        >
          <h3 className="text-sm font-bold text-slate-200 sm:col-span-full md:text-base">Provisionamento de instância</h3>
          <div>
            <label htmlFor="lab-profile" className="mb-1 block text-xs text-slate-300">Perfil de Recursos</label>
            <select
              id="lab-profile"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              className={INPUT}
            >
              {(data?.profiles || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="lab-owner" className="mb-1 block text-xs text-slate-300">Usuário / Responsável</label>
            <input
              type="text"
              id="lab-owner"
              maxLength="64"
              value={ownerUsername}
              onChange={(e) => setOwnerUsername(e.target.value)}
              className={INPUT}
              required
            />
          </div>

          <div>
            <label htmlFor="lab-ttl" className="mb-1 block text-xs text-slate-300">Expiração (minutos)</label>
            <input
              type="number"
              id="lab-ttl"
              required
              min="5"
              max="240"
              value={ttlMinutes}
              onChange={(e) => setTtlMinutes(e.target.value)}
              className={INPUT}
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting || !data?.agentOnline}
              aria-busy={submitting}
              className={`${BUTTON} w-full border-transparent bg-indigo-600 text-white enabled:hover:bg-indigo-500`}
            >
              {submitting
                ? <LoaderCircle aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />
                : <CirclePlus aria-hidden="true" className="size-4 shrink-0" />}
              {submitting ? 'Enviando solicitação…' : 'Solicitar VM'}
            </button>
          </div>
        </form>

        <div className={PANEL}>
          <h3 id="lab-active-title" className="mb-3 text-sm font-bold text-slate-200 md:text-base">Instâncias ativas</h3>
          <div className={TABLE_SCROLL} role="region" aria-labelledby="lab-active-title" tabIndex={0}>
            <table className={TABLE}>
              <thead className={TABLE_HEAD}>
                <tr>
                  <th scope="col">Instância</th>
                  <th scope="col">Responsável</th>
                  <th scope="col">Recursos</th>
                  <th scope="col">IP</th>
                  <th scope="col">RDP (3389)</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/70 text-slate-300">
                {instances.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center text-slate-400">
                      Nenhuma instância de laboratório provisionada no momento.
                    </td>
                  </tr>
                ) : (
                  instances.map((vm) => {
                    const action = pendingActions.get(vm.instanceName);
                    return (
                      <tr key={vm.id} className="align-top hover:bg-slate-800/70">
                        <th scope="row" className="font-mono text-xs text-slate-100">{vm.instanceName}</th>
                        <td>{vm.ownerUsername}</td>
                        <td>
                          {vm.cpus} vCPU · {vm.memoryMb} MB
                        </td>
                        <td className="font-mono text-xs">{vm.state === 'RUNNING' ? vm.ipAddress || 'Aguardando IP' : '—'}</td>
                        <td>
                          {vm.state === 'RUNNING' && vm.ipAddress && vm.rdpReady && !overviewError && data.agentOnline ? (
                            <span className="text-emerald-400">Pronto ({vm.ipAddress}:3389)</span>
                          ) : (
                            <span className="text-slate-400">{vm.state !== 'RUNNING' ? '—' : overviewError || !data.agentOnline
                              ? 'Sem atualização' : vm.ipAddress ? 'TCP 3389 indisponível' : 'Aguardando IP'}</span>
                          )}
                        </td>
                        <td>
                          <span className={`${BADGE} ${STATE_TONE[vm.state] ?? NEUTRAL_TONE}`}>{vm.state}</span>
                          {vm.error && <p className="mt-1 text-xs text-rose-300">{vm.error}</p>}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-2">
                            {vm.state === 'RUNNING' && (
                              <button
                                type="button"
                                disabled={Boolean(action) || !data?.agentOnline}
                                onClick={() => runVmAction(vm.instanceName, 'acpipowerbutton')}
                                aria-busy={action === 'acpipowerbutton'}
                                className={`${ACTION} border-slate-600 text-slate-200 enabled:hover:bg-slate-700`}
                              >
                                {action === 'acpipowerbutton'
                                  ? <LoaderCircle aria-hidden="true" className="size-3 shrink-0 motion-safe:animate-spin" />
                                  : <Power aria-hidden="true" className="size-3 shrink-0" />}
                                {action === 'acpipowerbutton' ? 'Enviando desligamento…' : 'Desligar'}
                              </button>
                            )}
                            {vm.state === 'STOPPED' && (
                              <button
                                type="button"
                                disabled={Boolean(action) || !data?.agentOnline}
                                onClick={() => runVmAction(vm.instanceName, 'start')}
                                aria-busy={action === 'start'}
                                className={`${ACTION} border-slate-600 text-slate-200 enabled:hover:bg-slate-700`}
                              >
                                {action === 'start'
                                  ? <LoaderCircle aria-hidden="true" className="size-3 shrink-0 motion-safe:animate-spin" />
                                  : <Power aria-hidden="true" className="size-3 shrink-0" />}
                                {action === 'start' ? 'Iniciando…' : 'Iniciar'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={Boolean(action) || vm.state === 'PROVISIONING' || (!data?.agentOnline && vm.state !== 'QUEUED')}
                              onClick={() => runVmAction(vm.instanceName, 'delete')}
                              aria-busy={action === 'delete'}
                              className={`${ACTION} border-rose-500/40 text-rose-300 enabled:hover:bg-rose-500/15`}
                            >
                              {action === 'delete'
                                ? <LoaderCircle aria-hidden="true" className="size-3 shrink-0 motion-safe:animate-spin" />
                                : <Trash2 aria-hidden="true" className="size-3 shrink-0" />}
                              {action === 'delete' ? 'Excluindo…' : 'Destruir'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
