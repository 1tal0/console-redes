import React, { useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import api from '../services/api';
import { startPolling } from '../services/polling';
import { formatDateTime } from '../utils/formatDate';

// Logs operacionais do agente (A15-PEND-004): execução no host, distinta da auditoria (ações dos usuários) e do
// histórico (ciclo de vida). O navegador consulta só o backend (/api/lab/logs); o agente e seu token ficam no servidor.
const PANEL = 'min-w-0 rounded-xl border border-slate-700 bg-slate-800 p-4 md:p-5';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400';
const INPUT = `min-h-11 w-full rounded border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-100 ${FOCUS}`;
const BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded border px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS}`;
const WARNING = 'flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300 [overflow-wrap:anywhere]';
const OUTCOME = {
  sucesso: ['● Sucesso', 'text-emerald-300'],
  recusado: ['⊘ Recusado', 'text-amber-300'],
  falha: ['✕ Falha', 'text-rose-300']
};
const PURPOSE = { provisionar: 'provisionamento', prontidao: 'prontidão', iniciar: 'início', desligar: 'desligamento',
  excluir: 'exclusão', 'limpeza-parcial': 'limpeza parcial', reconciliar: 'reconciliação' };
const EMPTY = { operationId: '', vm: '', action: '', outcome: '' };
const PAGE = 25;

function errorText(error) {
  if (error.response?.status === 503) return error.response.data?.error || 'Agente indisponível: logs do host inacessíveis agora.';
  return error.response?.data?.error || (error.response ? `HTTP ${error.response.status}` : 'Sem comunicação com o console.');
}

export default function LabLogsPanel({ initialFilter }) {
  const [form, setForm] = useState({ ...EMPTY, ...initialFilter });
  const [applied, setApplied] = useState({ ...EMPTY, ...initialFilter });
  const [cursors, setCursors] = useState([undefined]);
  const [page, setPage] = useState(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);
  const current = cursors.at(-1);

  useEffect(() => {
    const next = { ...EMPTY, ...initialFilter };
    setForm(next); setApplied(next); setCursors([undefined]);
  }, [initialFilter]);

  useEffect(() => {
    setLoading(true);
    const params = { limit: PAGE, before: current };
    for (const [key, value] of Object.entries(applied)) if (value.trim()) params[key] = value.trim();
    const fetchPage = async (signal, headers) => (await api.get('/lab/logs', { params, signal, headers, timeout: 9000 })).data;
    const accept = data => { setPage(data); setError(''); setLoading(false); };
    const fail = err => { setError(errorText(err)); setLoading(false); };
    // Primeira página acompanha novas execuções (5 s); páginas anteriores são estáveis e consultadas uma vez.
    if (current === undefined) return startPolling(fetchPage, accept, fail, setStale);
    const controller = new AbortController();
    setStale(false);
    fetchPage(controller.signal, {}).then(accept, err => { if (!controller.signal.aborted) fail(err); });
    return () => controller.abort();
  }, [applied, current]);

  function submit(event) {
    event.preventDefault();
    setApplied({ ...form }); setCursors([undefined]);
  }
  function clear() {
    setForm(EMPTY); setApplied(EMPTY); setCursors([undefined]);
  }

  const entries = page?.entries || [];
  return (
    <section className={`${PANEL} space-y-4`} aria-labelledby="lab-logs-title">
      <div>
        <h3 id="lab-logs-title" className="text-sm font-bold md:text-base">Logs operacionais do agente {page?.scope === 'próprias' ? '(suas instâncias)' : ''}</h3>
        <p className="mt-1 text-xs text-slate-400">
          Execução das operações no host (clonar, configurar, iniciar, desligar, excluir, limpezas, reconciliações e recusas), com
          duração real. Ações dos usuários ficam na Auditoria; o ciclo de vida das instâncias, no Histórico e em Transições.
          {page?.source && ` Fonte: ${page.source}.`}
        </p>
      </div>

      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros dos logs do agente">
        <div className="lg:col-span-2">
          <label htmlFor="lablog-op" className="mb-1 block text-xs text-slate-300">operationId da tarefa</label>
          <input id="lablog-op" className={`${INPUT} font-mono`} value={form.operationId} placeholder="ex.: 0b6c…"
            onChange={e => setForm({ ...form, operationId: e.target.value })} />
        </div>
        <div>
          <label htmlFor="lablog-vm" className="mb-1 block text-xs text-slate-300">VM (nome LAB-… ou UUID)</label>
          <input id="lablog-vm" className={`${INPUT} font-mono`} value={form.vm} onChange={e => setForm({ ...form, vm: e.target.value })} />
        </div>
        <div>
          <label htmlFor="lablog-action" className="mb-1 block text-xs text-slate-300">Operação</label>
          <select id="lablog-action" className={INPUT} value={form.action} onChange={e => setForm({ ...form, action: e.target.value })}>
            <option value="">Todas</option>
            {(page?.actions || []).map(action => <option key={action} value={action}>{action}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="lablog-outcome" className="mb-1 block text-xs text-slate-300">Resultado</label>
          <select id="lablog-outcome" className={INPUT} value={form.outcome} onChange={e => setForm({ ...form, outcome: e.target.value })}>
            <option value="">Todos</option>
            {Object.entries(OUTCOME).map(([id, [label]]) => <option key={id} value={id}>{label.slice(2)}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-full">
          <button type="submit" className={`${BUTTON} border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500`}>
            <Search aria-hidden="true" className="size-4" />Filtrar</button>
          <button type="button" onClick={clear} className={`${BUTTON} border-slate-600 text-slate-300 hover:bg-slate-700`}>
            <X aria-hidden="true" className="size-4" />Limpar filtros</button>
        </div>
      </form>

      {stale && <p role="status" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
        Logs desatualizados: sem resposta do console há 3 ciclos (15 s).</p>}
      {error && <p role="alert" className={WARNING}><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{error}</p>}

      {loading && !page ? <p role="status" className="text-sm text-slate-300">Carregando logs do agente…</p>
        : !error && entries.length === 0 ? <p className="text-sm text-slate-400">Nenhum registro para os filtros aplicados.</p>
          : entries.length > 0 && (
            <div className={`overflow-x-auto rounded-lg border border-slate-700 bg-slate-900/60 ${FOCUS}`} role="region" aria-labelledby="lab-logs-title" tabIndex={0}>
              <table className="w-full text-left text-xs [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
                <thead className="border-b border-slate-700 bg-slate-900/60 uppercase text-slate-400"><tr>
                  {['Horário', 'Operação', 'VM', 'Resultado', 'Duração', 'operationId / correlação', 'Detalhe'].map(l => <th key={l} scope="col">{l}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-700/70 text-slate-300">
                  {entries.map(entry => (
                    <tr key={entry.id} className="align-top">
                      <td className="whitespace-nowrap font-mono">{formatDateTime(entry.ts)}</td>
                      <td><span className="font-semibold text-slate-100">{entry.action}</span>
                        {entry.purpose && <div className="text-slate-500">motivo: {PURPOSE[entry.purpose] || entry.purpose}</div>}
                        <div className="font-mono text-slate-500">{entry.route}</div></td>
                      <td className="font-mono">{entry.vm || '—'}{entry.uuid && <div className="text-slate-500">{entry.uuid}</div>}</td>
                      <td className={`whitespace-nowrap font-semibold ${OUTCOME[entry.outcome]?.[1] || ''}`}>
                        {OUTCOME[entry.outcome]?.[0] || entry.outcome}{entry.status && <div className="font-mono font-normal text-slate-500">HTTP {entry.status}</div>}</td>
                      <td className="whitespace-nowrap tabular-nums">{entry.durationMs != null ? `${entry.durationMs} ms` : '—'}</td>
                      <td className="font-mono [overflow-wrap:anywhere]">
                        {entry.operationId ? (
                          <button type="button" className={`text-left text-indigo-300 underline-offset-2 hover:underline ${FOCUS}`}
                            onClick={() => { const next = { ...EMPTY, operationId: entry.operationId }; setForm(next); setApplied(next); setCursors([undefined]); }}
                            aria-label={`Filtrar pelo operationId ${entry.operationId}`}>{entry.operationId}</button>
                        ) : '—'}
                        {entry.correlationId && <div className="text-slate-500">corr. {entry.correlationId.slice(0, 8)}</div>}
                      </td>
                      <td className="[overflow-wrap:anywhere]">{entry.state}{entry.message && <div className={entry.outcome === 'sucesso' ? 'text-slate-400' : 'text-rose-300'}>{entry.message}</div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

      <nav aria-label="Paginação dos logs do agente" className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={cursors.length === 1} onClick={() => setCursors(cursors.slice(0, -1))}
          className={`${BUTTON} border-slate-600 text-slate-300 hover:bg-slate-700`}><ChevronLeft aria-hidden="true" className="size-4" />Mais recentes</button>
        <button type="button" disabled={!page?.nextBefore} onClick={() => setCursors([...cursors, page.nextBefore])}
          className={`${BUTTON} border-slate-600 text-slate-300 hover:bg-slate-700`}>Mais antigos<ChevronRight aria-hidden="true" className="size-4" /></button>
        <span className="text-xs text-slate-400">Página {cursors.length} · até {PAGE} registros, do mais recente para o mais antigo</span>
      </nav>
    </section>
  );
}
