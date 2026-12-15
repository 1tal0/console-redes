import React, { useState } from 'react';
import { useServicePoll } from '../services/useServicePoll';
import { configRequest } from '../services/configRequest';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';
import { useConfirmAction } from './ConfirmActionDialog';

const DNS_CONSEQUENCE = 'O Console fará backup, validará as zonas e recarregará o BIND 9. Registros A da rede interna podem atualizar o PTR associado.';

const FORWARD = 'empresa.test';
const REVERSE = '100.168.192.in-addr.arpa';
const TYPES = ['A', 'MX', 'CNAME'];
const QUERY_TYPES = [...TYPES, 'PTR', 'NS', 'SOA'];
const VISIBLE_TYPES = new Set([...QUERY_TYPES]);
const OPERATIONS = { create: 'Criação', update: 'Alteração', delete: 'Exclusão', restore: 'Restauração' };
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const EMPTY = { name: '', type: 'A', value: '', ttl: '300', priority: '10' };
const INPUT = 'rounded border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-100';
const BUTTON = 'rounded border border-slate-600 px-3 py-2 text-sm hover:bg-slate-700 disabled:opacity-50';
const PANEL = 'space-y-3 rounded-xl border border-slate-700 bg-slate-800 p-4';
const TIMEOUT = 310000;

function validName(value) {
  const name = value.replace(/\.$/, '');
  return name.length <= 253 && !/\s/.test(name) && name.split('.').every(label => LABEL.test(label));
}

function validOwner(value) {
  const name = value.toLowerCase().replace(/\.$/, '');
  return value === '@' || (validName(value) && (!name.includes('.') || name === FORWARD || name.endsWith(`.${FORWARD}`)));
}

function validIpv4(value) {
  const parts = value.split('.');
  return !/\s/.test(value) && parts.length === 4
    && parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

function validNumber(value, max) {
  return /^\d+$/.test(value) && Number(value) <= max;
}

function textError(error) {
  return error.response?.data?.error || 'Não foi possível comunicar com o servidor. Atualize o painel para conferir o estado.';
}

function fromRow([name, ttl, , type, value]) {
  if (type !== 'MX') return { name, ttl, type, value };
  const [priority, target] = value.split(/\s+/);
  return { name, ttl, type, value: target, priority: Number(priority) };
}

export default function DnsView({ userRole }) {
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [original, setOriginal] = useState(null);
  const [zone, setZone] = useState(FORWARD);
  const [name, setName] = useState('site.empresa.test');
  const [type, setType] = useState('A');
  const [answer, setAnswer] = useState(null);
  const [queryError, setQueryError] = useState('');
  const [querying, setQuerying] = useState(false);
  const [older, setOlder] = useState(false);
  const { data, setData, loading, error: pollError, stale } = useServicePoll('/dns', refresh, textError, true);
  const { confirm, dialog } = useConfirmAction();
  const admin = userRole === 'admin';

  function reload() {
    setError('');
    setRefresh(value => value + 1);
  }

  async function earlier() {
    setOlder(true);
    setError('');
    try {
      const { data: page } = await api.get('/dns', { params: { before: data.nextBefore }, timeout: 60000 });
      setData(previous => ({ ...previous, history: [...previous.history, ...page.history], nextBefore: page.nextBefore }));
    } catch (err) {
      setError(textError(err));
    } finally {
      setOlder(false);
    }
  }

  // confirmation: { action, target, danger } — mesmo diálogo de Serviços, VMs, NTP e Configurações.
  async function change(method, body, confirmation, endpoint = '/dns') {
    if (!admin || working) return;
    if (!(await confirm({ server: data.server, consequence: DNS_CONSEQUENCE, ...confirmation }))) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const { data: result } = await configRequest({ url: endpoint, method, data: body, timeout: TIMEOUT });
      setNotice(`Operação #${result.id} concluída. Serial direto: ${result.forwardSerial}. Serial reverso: ${result.reverseSerial}.`);
      setOriginal(null);
      setForm(EMPTY);
      reload();
    } catch (err) {
      setError(textError(err));
    } finally {
      setWorking(false);
    }
  }

  async function lookup(event) {
    event.preventDefault();
    if (querying || !validName(name)) return;
    setQuerying(true);
    setQueryError('');
    setAnswer(null);
    try {
      const { data: result } = await api.get('/dns/query', { params: { name, type } });
      setAnswer(result);
    } catch (err) {
      setQueryError(textError(err));
    } finally {
      setQuerying(false);
    }
  }

  const validRecord = validOwner(form.name)
    && (form.type === 'A' ? validIpv4(form.value) : validName(form.value))
    && validNumber(form.ttl, 2147483647) && (form.type !== 'MX' || validNumber(form.priority, 65535));
  const busy = loading || working || older;

  function submit(event) {
    event.preventDefault();
    if (!validRecord || busy) return;
    const { name, type, value, ttl, priority } = form;
    const record = { name, type, value, ttl: Number(ttl), ...(type === 'MX' && { priority: Number(priority) }) };
    const before = original ? `${original.name} ${original.type} ${original.value} → ` : '';
    void change(original ? 'put' : 'post', { original, record }, { action: original ? 'Alterar registro' : 'Criar registro',
      target: `${before}${name} ${type} ${value} (TTL ${ttl}${type === 'MX' ? `, prioridade ${priority}` : ''})` });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">DNS (BIND 9)</h2>
        <button type="button" className={BUTTON} disabled={busy} onClick={reload}>Atualizar</button>
      </div>
      {pollError && <p role="alert" className="text-red-300">{pollError}</p>}
      {stale && <p role="status" className="text-amber-300">Dados DNS desatualizados. Sem coleta válida há 15 segundos.</p>}
      {loading && <p role="status" className="text-sm text-slate-300">Carregando zonas DNS…</p>}
      {working && <p role="status" className="text-sm text-indigo-300">Validando zonas e confirmando os seriais…</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      {data && (
        <>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[['Estado do BIND', data.service], ['Servidor e porta', `${data.server}:${data.port}`],
              ['Zona direta · serial', `${FORWARD} · ${data.zones[FORWARD].serial}`],
              ['Zona reversa · serial', `${REVERSE} · ${data.zones[REVERSE].serial}`]].map(([label, value]) => (
              <div key={label} className={PANEL}><dt className="text-xs text-slate-400">{label}</dt><dd className="break-words text-sm font-semibold">{value}</dd></div>
            ))}
          </dl>
          <section className={PANEL}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Registros DNS</h3>
              <select aria-label="Zona" className={INPUT} value={zone} onChange={event => setZone(event.target.value)}>
                <option value={FORWARD}>Zona direta</option><option value={REVERSE}>Zona reversa</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm [&_td]:p-2 [&_th]:p-2">
                <thead><tr>{['Nome', 'Tipo', 'Valor ou destino', 'TTL / prioridade', ...(admin ? ['Ações'] : [])].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>{data.zones[zone].records.filter(row => VISIBLE_TYPES.has(row[3])).map(row => {
                  const record = fromRow(row);
                  const editable = zone === FORWARD && TYPES.includes(record.type);
                  return <tr className="border-t border-slate-700" key={JSON.stringify(row)}>
                    <td>{record.name}</td><td>{record.type}</td><td className="break-all">{record.value}</td>
                    <td>{record.ttl}{record.priority !== undefined && ` / ${record.priority}`}</td>
                    {admin && <td>{editable ? <div className="flex gap-2">
                      <button type="button" className={BUTTON} disabled={busy} onClick={() => {
                        setOriginal(record);
                        setForm({ ...EMPTY, ...record, ttl: String(record.ttl), priority: String(record.priority ?? 10) });
                      }}>Editar</button>
                      <button type="button" className={BUTTON} disabled={busy} onClick={() =>
                        void change('delete', { original: record }, { action: 'Excluir registro', target: `${record.name} ${record.type} ${record.value}`, danger: true })}>Excluir</button>
                    </div> : '—'}</td>}
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </section>
          {admin && <form className={PANEL} onSubmit={submit}>
            <h3 className="font-semibold">{original ? `Editar ${original.name}` : 'Criar registro na zona direta'}</h3>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-xs">Nome<input className={INPUT} value={form.name} maxLength={254} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
              <label className="grid gap-1 text-xs">Tipo<select className={INPUT} value={form.type} onChange={event => setForm({ ...form, type: event.target.value })}>{TYPES.map(value => <option key={value}>{value}</option>)}</select></label>
              <label className="grid gap-1 text-xs">{form.type === 'A' ? 'IPv4' : 'Destino (FQDN)'}<input className={INPUT} value={form.value} maxLength={254} onChange={event => setForm({ ...form, value: event.target.value })} /></label>
              <label className="grid gap-1 text-xs">TTL (segundos)<input className={INPUT} type="number" min="0" max="2147483647" value={form.ttl} onChange={event => setForm({ ...form, ttl: event.target.value })} /></label>
              {form.type === 'MX' && <label className="grid gap-1 text-xs">Prioridade<input className={INPUT} type="number" min="0" max="65535" value={form.priority} onChange={event => setForm({ ...form, priority: event.target.value })} /></label>}
              <button type="submit" className={BUTTON} disabled={!validRecord || busy}>Aplicar</button>
              {original && <button type="button" className={BUTTON} onClick={() => { setOriginal(null); setForm(EMPTY); }}>Cancelar edição</button>}
            </div>
            {!validRecord && (form.name || form.value) && <p className="text-xs text-amber-300">Revise o nome, o destino e os valores numéricos.</p>}
          </form>}
        </>
      )}
      <form className={PANEL} onSubmit={lookup}>
        <h3 className="font-semibold">Teste de resolução (dig)</h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs">Nome consultado<input className={INPUT} value={name} maxLength={254} onChange={event => setName(event.target.value)} /></label>
          <label className="grid gap-1 text-xs">Tipo<select className={INPUT} value={type} onChange={event => setType(event.target.value)}>{QUERY_TYPES.map(value => <option key={value}>{value}</option>)}</select></label>
          <button className={BUTTON} disabled={!validName(name) || querying}>{querying ? 'Consultando…' : 'Consultar'}</button>
        </div>
        {queryError && <p role="alert" className="text-sm text-red-300">{queryError}</p>}
        {answer && <div><p role="status" className="text-sm font-semibold">{answer.status}</p><pre className="overflow-auto whitespace-pre-wrap text-xs text-slate-300">{answer.answer}</pre></div>}
      </form>
      {data && <>
        <section className={PANEL}>
          <h3 className="font-semibold">Histórico das zonas</h3>
          {data.history.length === 0 && <p className="text-sm text-slate-400">Nenhuma operação registrada.</p>}
          {data.history.map(version => <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-2 text-sm">
            <span>#{version.id} · {OPERATIONS[version.operation]} · {version.created_by} · {formatDateTime(version.created_at.replace(' ', 'T') + 'Z')} · {version.status === 'applied' ? `Serial ${version.forward_serial} / ${version.reverse_serial}` : ({ running: 'Em execução', unknown: 'Resultado desconhecido', failed: 'Falhou' })[version.status]}</span>
            {admin && version.status === 'applied' && <button type="button" className={BUTTON} disabled={busy} onClick={() =>
              void change('post', { versionId: version.id }, { action: 'Restaurar zonas', target: `Conteúdo das duas zonas salvo antes da operação #${version.id}`, danger: true }, '/dns/restore')}>Restaurar estado anterior</button>}
          </div>)}
          {data.nextBefore && <button type="button" className={BUTTON} disabled={busy} onClick={() => void earlier()}>Carregar versões anteriores</button>}
        </section>
        <details className={PANEL}>
          <summary className="cursor-pointer font-semibold">Últimas 30 linhas do named</summary>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs text-slate-300">{data.logs?.join('\n') || 'Sem logs disponíveis.'}</pre>
        </details>
      </>}
      {dialog}
    </div>
  );
}
