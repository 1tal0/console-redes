import React, { useState } from 'react';
import { useServicePoll } from '../services/useServicePoll';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';
import { useConfirmAction } from './ConfirmActionDialog';

const DHCP_CONSEQUENCE = 'O Console fará backup, validará o arquivo e reiniciará o Kea na interface interna. As concessões atuais podem permanecer válidas até a renovação.';

const EMPTY = { 'hw-address': '', 'ip-address': '' };
const SECTIONS = ['Concessões', 'Reservas estáticas', 'Configuração, logs e histórico'];
const OPERATIONS = { create: 'Criação', update: 'Alteração', delete: 'Exclusão', restore: 'Restauração' };
const SOURCES = { reservation: 'Reserva atual', pool: 'Pool dinâmico', outside: 'Fora do pool, sem reserva correspondente' };
const PANEL = 'space-y-4 rounded-xl border border-slate-700 bg-slate-800 p-4';
const INPUT = 'rounded border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-100';
const BUTTON = 'rounded border border-slate-600 px-3 py-2 text-sm hover:bg-slate-700 disabled:opacity-50';
const TABLE = 'w-full text-left text-sm [&_th]:p-2 [&_td]:p-2';

function failure(error) {
  return error.response?.data?.error || 'Falha de comunicação. Atualize o painel para conferir o estado do Kea.';
}

function validMac(value) {
  return /^(?:[\da-f]{2}:){5}[\da-f]{2}$/i.test(value) && value.length === 17
    && value !== '00:00:00:00:00:00' && (parseInt(value.slice(0, 2), 16) & 1) === 0;
}

function validIp(value) {
  const host = value.match(/^192\.168\.100\.(0|[1-9]\d{0,2})$/)?.[1];
  const octet = Number(host);
  return value === `192.168.100.${host}` && octet > 0 && octet < 255 && octet !== 10
    && (octet < 100 || octet > 150);
}

function LeaseTable({ leases }) {
  return (
    <div className="overflow-x-auto">
      <table className={TABLE}>
        <thead><tr>{['Endereço IP', 'MAC', 'Hostname', 'Início', 'Expiração', 'Validade', 'Estado', 'Origem']
          .map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{leases.map(lease => (
          <tr key={lease.ip} className="border-t border-slate-700">
            <td>{lease.ip}</td><td>{lease.mac || '—'}</td><td>{lease.hostname || '—'}</td>
            <td>{formatDateTime(lease.startsAt * 1000)}</td><td>{formatDateTime(lease.expiresAt * 1000)}</td>
            <td>{lease.lifetime} s</td>
            <td className={lease.active ? 'text-emerald-300' : 'text-amber-300'}>
              {lease.state === 'declined' ? 'Recusada (conflito)' : lease.active ? 'Ativa' : 'Expirada'}
            </td>
            <td>{SOURCES[lease.origin]}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export default function DhcpView({ userRole }) {
  const [section, setSection] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [working, setWorking] = useState(false);
  const [older, setOlder] = useState(false);
  const [activeOnly, setActiveOnly] = useState(true);
  const [form, setForm] = useState(EMPTY);
  const [original, setOriginal] = useState(null);
  const { data, setData, loading, error: pollError, stale } = useServicePoll('/dhcp', refresh, failure, true);
  const { data: leases, error: leaseError, stale: leasesStale } = useServicePoll('/dhcp/leases', refresh, failure);
  const admin = userRole === 'admin';
  const busy = loading || working || older;
  const { confirm, dialog } = useConfirmAction();
  const current = data?.configuration.Dhcp4;
  const subnet = current?.subnet4[0];
  const valid = validMac(form['hw-address']) && validIp(form['ip-address']);
  const visibleLeases = leases?.leases.filter(lease => !activeOnly || lease.active) || [];

  function reload() {
    setError('');
    setRefresh(id => id + 1);
  }

  // confirmation: { action, target, danger } — mesmo diálogo de Serviços, VMs, NTP e Configurações.
  async function change(method, path, body, confirmation) {
    if (!admin || busy) return;
    if (!(await confirm({ server: 'Debian-Server (192.168.100.10) · Kea DHCPv4', consequence: DHCP_CONSEQUENCE, ...confirmation }))) return;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const { data: result } = await api.request({ method, url: path, data: body, timeout: 245000 });
      setNotice(`Configuração validada e Kea ativo. Operação #${result.id} registrada.`);
      setForm(EMPTY);
      setOriginal(null);
      reload();
    } catch (err) {
      setError(failure(err));
    } finally {
      setWorking(false);
    }
  }

  async function earlier() {
    setOlder(true);
    setError('');
    try {
      const { data: page } = await api.get('/dhcp', { params: { before: data.nextBefore }, timeout: 30000 });
      setData(previous => ({ ...previous, history: [...previous.history, ...page.history], nextBefore: page.nextBefore }));
    } catch (err) {
      setError(failure(err));
    } finally {
      setOlder(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">DHCP (Kea)</h2>
        <button className={BUTTON} type="button" disabled={busy} onClick={reload}>Atualizar</button>
      </header>
      {pollError && <p role="alert" className="text-red-300">{pollError}</p>}
      {stale && <p role="status" className="text-amber-300">Dados DHCP desatualizados. Sem coleta válida há 15 segundos.</p>}
      {leasesStale && <p role="status" className="text-amber-300">Concessões desatualizadas. Sem coleta válida há 15 segundos.</p>}
      {loading && <p role="status">Consultando o Kea…</p>}
      {working && <p role="status" className="text-indigo-300">Validando configuração e verificando o serviço…</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      {data && (
        <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ['Estado / interface', `${data.service} · ${subnet.interface}`],
            ['Sub-rede', subnet.subnet],
            ['Faixa dinâmica', subnet.pools.map(pool => pool.pool).join(', ')],
            ['DNS anunciado', subnet['option-data'].find(option => option.name === 'domain-name-servers').data],
            ['Tempo de concessão', `${current['valid-lifetime']} s`]
          ].map(([label, value]) => (
            <div className={PANEL} key={label}><dt className="text-xs text-slate-400">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>
          ))}
        </dl>
      )}
      <nav aria-label="Seções DHCP" className="flex flex-wrap gap-2">
        {SECTIONS.map((label, id) => <button type="button" key={label} aria-pressed={section === id}
          className={`${BUTTON} ${section === id ? 'bg-indigo-600' : 'bg-slate-800'}`}
          onClick={() => setSection(id)}>{label}</button>)}
      </nav>
      {section === 0 && <section className={PANEL}>
        <h3 className="font-semibold">Concessões de clientes</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={activeOnly}
          onChange={event => setActiveOnly(event.target.checked)} /> Somente ativas</label>
        {leaseError && <p role="alert" className="text-sm text-red-300">{leaseError}</p>}
        {leases && <p className="text-xs text-slate-400">A origem compara o IP e o MAC com a reserva configurada atualmente. Reservas sem concessão aparecem na seção Reservas estáticas.</p>}
        {visibleLeases.length > 0 && <LeaseTable leases={visibleLeases} />}
        {leases && visibleLeases.length === 0 && <p className="text-sm text-slate-400">{leases.available
          ? 'Nenhuma concessão para o filtro selecionado.'
          : 'O arquivo CSV ainda não está disponível no Debian.'}</p>}
      </section>}
      {section === 1 && data && <section className={PANEL}>
        <h3 className="font-semibold">Reservas estáticas</h3>
        <p className="text-sm text-slate-300">Excluir uma reserva mantém a concessão atual até que o cliente renove ou libere o endereço, ou que a concessão expire.</p>
        <div className="overflow-x-auto">
          <table className={TABLE}>
            <thead><tr><th scope="col">MAC</th><th scope="col">IPv4 reservado</th>{admin && <th scope="col">Ações</th>}</tr></thead>
            <tbody>{subnet.reservations.map(row => <tr key={row['hw-address']} className="border-t border-slate-700">
              <td>{row['hw-address']}</td><td>{row['ip-address']}</td>
              {admin && <td className="space-x-2">
                <button type="button" className={BUTTON} disabled={busy} onClick={() => { setOriginal(row); setForm(row); }}>Editar</button>
                <button type="button" className={BUTTON} disabled={busy} onClick={() =>
                  void change('delete', '/dhcp/reservations', { original: row }, { action: 'Excluir reserva', target: `${row['hw-address']} → ${row['ip-address']}`, danger: true })}>Excluir</button>
              </td>}
            </tr>)}</tbody>
          </table>
        </div>
        {subnet.reservations.length === 0 && <p className="text-sm text-slate-400">Nenhuma reserva cadastrada.</p>}
        {admin ? <form className="space-y-2 border-t border-slate-700 pt-3" onSubmit={event => {
          event.preventDefault();
          if (valid) void change(original ? 'put' : 'post', '/dhcp/reservations', { original, reservation: form },
            { action: original ? 'Editar reserva' : 'Criar reserva', target: `${original ? `${original['hw-address']} → ${original['ip-address']} passa a ` : ''}${form['hw-address']} → ${form['ip-address']}` });
        }}>
          <h4 className="font-semibold">{original ? `Editar reserva ${original['ip-address']}` : 'Nova reserva'}</h4>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs">MAC<input className={INPUT} maxLength={17} placeholder="08:00:27:12:34:56"
              value={form['hw-address']} onChange={event => setForm({ ...form, 'hw-address': event.target.value })} /></label>
            <label className="grid gap-1 text-xs">IPv4<input className={INPUT} maxLength={15} placeholder="192.168.100.20"
              value={form['ip-address']} onChange={event => setForm({ ...form, 'ip-address': event.target.value })} /></label>
            <button className={BUTTON} type="submit" disabled={busy || !valid}>Salvar reserva</button>
            {original && <button className={BUTTON} type="button" onClick={() => { setForm(EMPTY); setOriginal(null); }}>Cancelar edição</button>}
          </div>
          {!valid && (form['hw-address'] || form['ip-address']) && <p className="text-xs text-amber-300">
            Informe um MAC individual e um IPv4 de 192.168.100.0/24 fora do pool, excluindo o IP do Debian.
          </p>}
        </form> : <p className="text-sm text-slate-300">Somente leitura. Alterações exigem perfil administrador.</p>}
      </section>}
      {section === 2 && data && <>
        <section className={PANEL}>
          <h3 className="font-semibold">Configuração do Kea</h3>
          <p className={data.validation === 'passed' ? 'text-emerald-300' : 'text-red-300'} role="status">
            {data.validation === 'passed' ? 'O arquivo passou em kea-dhcp4 -t.' : 'O arquivo falhou em kea-dhcp4 -t.'}
          </p>
          <pre className="max-h-96 overflow-auto rounded bg-slate-900 p-3 text-xs">{JSON.stringify(data.configuration, null, 2)}</pre>
        </section>
        <details className={PANEL}>
          <summary className="cursor-pointer font-semibold">Últimas 30 linhas do Kea</summary>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{data.logs.join('\n') || 'Sem logs disponíveis.'}</pre>
        </details>
        <section className={PANEL}>
          <h3 className="font-semibold">Histórico da configuração</h3>
          {data.history.length === 0 && <p className="text-sm text-slate-400">Nenhuma operação registrada.</p>}
          {data.history.map(version => <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-2 text-sm">
            <span>#{version.id} · {OPERATIONS[version.operation]} · {version.created_by} · {formatDateTime(version.created_at.replace(' ', 'T') + 'Z')} · {version.status === 'applied' ? 'Aplicada' : 'Falhou'}</span>
            {admin && version.status === 'applied' && <button type="button" disabled={busy} className={BUTTON} onClick={() =>
              void change('post', `/dhcp/restore/${version.id}`, null, { action: 'Restaurar configuração', target: `Estado anterior à operação #${version.id}`, danger: true })}>Restaurar estado anterior</button>}
          </div>)}
          {data.nextBefore && <button type="button" className={BUTTON} disabled={busy} onClick={() => void earlier()}>Carregar versões anteriores</button>}
        </section>
      </>}
      {dialog}
    </div>
  );
}
