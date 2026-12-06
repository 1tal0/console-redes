import React, { useEffect, useState } from 'react';
import api from '../services/api';

export default function LabView() {
  const [data, setData] = useState(null);
  const [profileId, setProfileId] = useState('micro');
  const [ownerUsername, setOwnerUsername] = useState('aluno');
  const [ttlMinutes, setTtlMinutes] = useState(60);
  const [loading, setLoading] = useState(false);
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

  async function handleProvision(e) {
    e.preventDefault();
    setLoading(true);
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
      setLoading(false);
    }
  }

  async function handlePower(name, action) {
    setLoading(true);
    setFeedback('');
    try {
      await api.post(`/lab/vms/${encodeURIComponent(name)}/power`, { action }, { timeout: 50000 });
      setRefresh(value => value + 1);
    } catch (err) {
      setFeedback(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(name) {
    if (!window.confirm(`Excluir ${name}?`)) return;
    setLoading(true);
    setFeedback('');
    try {
      await api.delete(`/lab/vms/${encodeURIComponent(name)}`, { timeout: 50000 });
      setRefresh(value => value + 1);
    } catch (err) {
      setFeedback(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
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
            disabled={loading || !data?.agentOnline}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? 'Enfileirando...' : 'Solicitar VM'}
          </button>
        </div>
      </form>

      {overviewError && <p role="alert" className="text-sm text-amber-300">{overviewError}</p>}

      {feedback && (
        <div role="status" className="rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm">
          {feedback}
        </div>
      )}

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
              instances.map((vm) => (
                <tr key={vm.id}>
                  <td className="px-4 py-3 font-mono text-xs">{vm.instanceName}</td>
                  <td className="px-4 py-3">{vm.ownerUsername}</td>
                  <td className="px-4 py-3">
                    {vm.cpus} vCPU · {vm.memoryMb} MB
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{vm.ipAddress || 'Aguardando DHCP'}</td>
                  <td className="px-4 py-3">
                    {vm.rdpReady ? (
                      <span className="text-emerald-400">Pronto ({vm.ipAddress}:3389)</span>
                    ) : (
                      <span className="text-slate-400">Aguardando</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{vm.state}</span>
                    {vm.error && <p className="text-xs text-rose-300">{vm.error}</p>}
                  </td>
                  <td className="flex flex-wrap gap-2 px-4 py-3">
                    {vm.state === 'RUNNING' && (
                      <button
                        disabled={loading || !data?.agentOnline}
                        onClick={() => handlePower(vm.instanceName, 'acpipowerbutton')}
                        className="rounded bg-amber-600/80 px-2.5 py-1 text-xs hover:bg-amber-600"
                      >
                        Desligar
                      </button>
                    )}
                    {vm.state === 'STOPPED' && (
                      <button
                        disabled={loading || !data?.agentOnline}
                        onClick={() => handlePower(vm.instanceName, 'start')}
                        className="rounded bg-emerald-600/80 px-2.5 py-1 text-xs hover:bg-emerald-600"
                      >
                        Iniciar
                      </button>
                    )}
                    <button
                      disabled={loading || vm.state === 'PROVISIONING' || (!data?.agentOnline && vm.state !== 'QUEUED')}
                      onClick={() => handleDelete(vm.instanceName)}
                      className="rounded bg-rose-600/80 px-2.5 py-1 text-xs hover:bg-rose-600"
                    >
                      Destruir
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}