import React, { useEffect, useRef, useState } from 'react';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';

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
  if (error) return <p role="alert" className="text-sm text-amber-300">{error}</p>;
  if (!history) return <p role="status" className="text-sm text-slate-300">Carregando histórico…</p>;
  if (history.length === 0) return <p className="text-sm text-slate-400">Nenhuma solicitação de VM registrada.</p>;

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
          <tr>
            {['Instância', 'Responsável', 'Perfil e recursos', 'Situação', 'Registro e provisionamento', 'Expiração prevista', 'Encerramento'].map(label => (
              <th key={label} scope="col" className="px-4 py-3">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {history.map(vm => (
            <tr key={vm.id} className="align-top">
              <th scope="row" className="px-4 py-3 font-mono text-xs">{vm.instanceName}</th>
              <td className="px-4 py-3">{vm.ownerUsername}</td>
              <td className="px-4 py-3">
                {vm.profileId}
                <div className="text-xs text-slate-400">{vm.cpus} vCPU · {vm.memoryMb} MB</div>
              </td>
              <td className="px-4 py-3">
                {historyStatus(vm)}
                {vm.error && <p className="text-xs text-rose-300">{vm.error}</p>}
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                {formatDateTime(vm.createdAt)}
                {vm.provisionedAt && <div className="text-xs text-slate-400">Criada em {formatDateTime(vm.provisionedAt)}</div>}
              </td>
              <td className="whitespace-nowrap px-4 py-3">{formatDateTime(vm.expiresAt)}</td>
              <td className="whitespace-nowrap px-4 py-3">
                {formatDateTime(vm.closedAt)}
                {vm.closedBy && <div className="text-xs text-slate-400">{vm.closedBy === 'SYSTEM' ? 'Sistema' : vm.closedBy}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

  return (
    <div className="space-y-6 p-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">Laboratório Virtual sob Demanda</h2>
          <p className="text-sm text-slate-400">
            Clonagem a partir de BASE-LINUX-v1 via vdi-agent
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            data?.agentOnline ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
          }`}
        >
          {!data && !overviewError ? 'CONSULTANDO AGENTE' : data?.agentOnline ? 'AGENTE CONECTADO' : 'AGENTE INDISPONÍVEL'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">VMs ATIVAS / COTA</div>
          <div className="mt-1 text-2xl font-bold">
            {quotas.activeCount ?? 0} / {quotas.maxActiveVms ?? 3}
          </div>
          <div className="mt-1 text-xs text-slate-400">Na fila: {data?.queue?.length ?? 0}</div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">MEMÓRIA RESERVADA</div>
          <div className="mt-1 text-2xl font-bold">
            {quotas.usedRamMb ?? 0} / {quotas.maxRamMb ?? 4096} MB
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Host livre: {data?.inventory?.host?.freeMemoryMb ?? '—'} MB
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="text-xs text-slate-400">vCPUS ALOCADAS</div>
          <div className="mt-1 text-2xl font-bold">
            {quotas.usedCpus ?? 0} / {quotas.maxCpus ?? 4}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            VirtualBox: {data?.inventory?.host?.vboxVersion || '—'}
          </div>
        </div>
      </div>

      <nav aria-label="Seções do Laboratório" className="flex flex-wrap gap-2">
        {[['active', 'Instâncias Ativas'], ['history', 'Histórico']].map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={`rounded-lg border px-4 py-2 text-sm font-semibold ${section === id
              ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
              : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
          >
            {label}
          </button>
        ))}
      </nav>

      {overviewError && <p role="alert" className="text-sm text-amber-300">{overviewError}</p>}

      {feedback && (
        <div role="status" className="rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm">
          {feedback}
        </div>
      )}

      {section === 'history' && <HistoryPanel history={history} error={historyError} />}

      <section hidden={section !== 'active'} className="space-y-6" aria-label="Instâncias Ativas">
        <form
          onSubmit={handleProvision}
          className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4 md:grid-cols-4"
        >
          <div>
            <label htmlFor="lab-profile" className="mb-1 block text-xs text-slate-300">Perfil de Recursos</label>
            <select
              id="lab-profile"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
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
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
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
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting || !data?.agentOnline}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? 'Enviando solicitação…' : 'Solicitar VM'}
            </button>
          </div>
        </form>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Instância</th>
                <th className="px-4 py-3">Responsável</th>
                <th className="px-4 py-3">Recursos</th>
                <th className="px-4 py-3">IP</th>
                <th className="px-4 py-3">RDP (3389)</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {instances.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-4 py-6 text-center text-slate-400">
                    Nenhuma instância de laboratório provisionada no momento.
                  </td>
                </tr>
              ) : (
                instances.map((vm) => {
                    const action = pendingActions.get(vm.instanceName);
                    return (
                      <tr key={vm.id}>
                        <td className="px-4 py-3 font-mono text-xs">{vm.instanceName}</td>
                        <td className="px-4 py-3">{vm.ownerUsername}</td>
                        <td className="px-4 py-3">
                          {vm.cpus} vCPU · {vm.memoryMb} MB
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{vm.state === 'RUNNING' ? vm.ipAddress || 'Aguardando IP' : '—'}</td>
                        <td className="px-4 py-3">
                          {vm.state === 'RUNNING' && vm.ipAddress && vm.rdpReady && !overviewError && data.agentOnline ? (
                            <span className="text-emerald-400">Pronto ({vm.ipAddress}:3389)</span>
                          ) : (
                            <span className="text-slate-400">{vm.state !== 'RUNNING' ? '—' : overviewError || !data.agentOnline
                              ? 'Sem atualização' : vm.ipAddress ? 'TCP 3389 indisponível' : 'Aguardando IP'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-semibold">{vm.state}</span>
                          {vm.error && <p className="text-xs text-rose-300">{vm.error}</p>}
                        </td>
                        <td className="flex flex-wrap gap-2 px-4 py-3">
                          {vm.state === 'RUNNING' && (
                            <button
                              type="button"
                              disabled={Boolean(action) || !data?.agentOnline}
                              onClick={() => runVmAction(vm.instanceName, 'acpipowerbutton')}
                              className="rounded bg-amber-600/80 px-2.5 py-1 text-xs hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {action === 'acpipowerbutton' ? 'Enviando desligamento…' : 'Desligar'}
                            </button>
                          )}
                          {vm.state === 'STOPPED' && (
                            <button
                              type="button"
                              disabled={Boolean(action) || !data?.agentOnline}
                              onClick={() => runVmAction(vm.instanceName, 'start')}
                              className="rounded bg-emerald-600/80 px-2.5 py-1 text-xs hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {action === 'start' ? 'Iniciando…' : 'Iniciar'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(action) || vm.state === 'PROVISIONING' || (!data?.agentOnline && vm.state !== 'QUEUED')}
                            onClick={() => runVmAction(vm.instanceName, 'delete')}
                            className="rounded bg-rose-600/80 px-2.5 py-1 text-xs hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {action === 'delete' ? 'Excluindo…' : 'Destruir'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
