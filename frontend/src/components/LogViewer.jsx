import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCcw, Search } from 'lucide-react';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';

// Logs com filtros e paginação (seção 4, p.2). Mensagens exibidas como texto (React escapa o conteúdo).
const PRIORITIES = ['emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug'];
const FIELD = 'min-h-11 md:min-h-9 rounded border border-slate-600 bg-slate-900 px-2 text-xs text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-400';
const BTN = 'inline-flex min-h-11 md:min-h-9 items-center gap-1.5 rounded border border-slate-600 px-3 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-indigo-400';

function toIso(local) {
  if (!local) return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export default function LogViewer({ sources = [], fixedType, title = 'Logs', defaultType }) {
  const [type, setType] = useState(fixedType || defaultType || sources[0]?.id || 'system');
  const [form, setForm] = useState({ since: '', until: '', priority: '', q: '', limit: '50' });
  const [applied, setApplied] = useState(form);
  const [cursors, setCursors] = useState([undefined]);
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const current = cursors.at(-1);

  useEffect(() => { if (fixedType) setType(fixedType); }, [fixedType]);
  useEffect(() => { if (!fixedType && !type && sources[0]) setType(sources[0].id); }, [sources, fixedType, type]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { type, limit: applied.limit, cursor: current, since: toIso(applied.since), until: toIso(applied.until),
        priority: applied.priority === '' ? undefined : applied.priority, q: applied.q || undefined };
      const { data } = await api.get('/logs', { params, timeout: 15000 });
      setPage(data);
    } catch (err) {
      setPage(null);
      setError(err.response?.data?.error || 'Falha ao obter logs.');
    } finally {
      setLoading(false);
    }
  }, [type, applied, current]);

  useEffect(() => { void load(); }, [load]);

  function submit(event) {
    event.preventDefault();
    setCursors([undefined]);
    setApplied(form);
  }

  const isFile = page?.note;
  return (
    <section aria-label={title} className="space-y-3">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2" aria-label="Filtros de log">
        {!fixedType && (
          <label className="flex flex-col text-[11px] text-slate-400">Fonte
            <select className={FIELD} value={type} onChange={e => { setType(e.target.value); setCursors([undefined]); }}>
              {sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        )}
        <label className="flex flex-col text-[11px] text-slate-400">Desde
          <input type="datetime-local" className={FIELD} value={form.since} onChange={e => setForm({ ...form, since: e.target.value })} disabled={isFile} />
        </label>
        <label className="flex flex-col text-[11px] text-slate-400">Até
          <input type="datetime-local" className={FIELD} value={form.until} onChange={e => setForm({ ...form, until: e.target.value })} disabled={isFile} />
        </label>
        <label className="flex flex-col text-[11px] text-slate-400">Prioridade máxima
          <select className={FIELD} value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} disabled={isFile}>
            <option value="">Todas</option>
            {PRIORITIES.map((label, index) => <option key={label} value={index}>{index} · {label}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-[11px] text-slate-400">Texto
          <input type="search" maxLength={100} className={FIELD} value={form.q} onChange={e => setForm({ ...form, q: e.target.value })} placeholder="ex.: LOGIN" />
        </label>
        <label className="flex flex-col text-[11px] text-slate-400">Por página
          <select className={FIELD} value={form.limit} onChange={e => setForm({ ...form, limit: e.target.value })}>
            {['25', '50', '100', '200'].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button type="submit" className={BTN}><Search aria-hidden="true" className="size-3.5" />Filtrar</button>
        <button type="button" className={BTN} onClick={() => { setCursors([undefined]); void load(); }}><RefreshCcw aria-hidden="true" className="size-3.5" />Mais recentes</button>
      </form>

      {page?.note && <p className="text-[11px] text-slate-500">{page.note}</p>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {loading && <p role="status" className="text-xs text-slate-400">Carregando logs…</p>}
      {!loading && page && page.entries.length === 0 && <p className="text-xs text-slate-400">Nenhuma entrada para os filtros escolhidos.</p>}
      {page && page.entries.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-950" role="region" aria-label="Entradas de log" tabIndex={0}>
          <table className="w-full text-left font-mono text-[11px]">
            <thead className="bg-slate-900 text-slate-400"><tr>
              <th scope="col" className="px-2 py-1.5">Horário</th><th scope="col" className="px-2 py-1.5">Prioridade</th>
              <th scope="col" className="px-2 py-1.5">Origem</th><th scope="col" className="px-2 py-1.5">Mensagem</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-800 text-slate-300">
              {page.entries.map((entry, index) => (
                <tr key={entry.cursor || index} className="align-top">
                  <td className="whitespace-nowrap px-2 py-1">{entry.time ? formatDateTime(entry.time) : '—'}</td>
                  <td className={`px-2 py-1 ${entry.priority !== null && entry.priority <= 3 ? 'text-rose-300' : entry.priority === 4 ? 'text-amber-300' : ''}`}>
                    {entry.priority === null ? '—' : `${entry.priority} ${PRIORITIES[entry.priority]}`}</td>
                  <td className="px-2 py-1">{entry.identifier || entry.unit || '—'}</td>
                  <td className="px-2 py-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{entry.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav aria-label="Paginação dos logs" className="flex items-center gap-2">
        <button type="button" className={BTN} disabled={cursors.length <= 1 || loading} onClick={() => setCursors(cursors.slice(0, -1))}>
          <ChevronLeft aria-hidden="true" className="size-3.5" />Mais recentes</button>
        <span className="text-xs text-slate-400">Página {cursors.length}</span>
        <button type="button" className={BTN} disabled={!page?.nextCursor || loading} onClick={() => setCursors([...cursors, page.nextCursor])}>
          Mais antigas<ChevronRight aria-hidden="true" className="size-3.5" /></button>
        {page?.collectedAt && <span className="text-[11px] text-slate-500">Coletado em {formatDateTime(page.collectedAt)}</span>}
      </nav>
    </section>
  );
}
