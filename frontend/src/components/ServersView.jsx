import React, { useEffect, useState } from 'react';
import { Server, HardDrive } from 'lucide-react';
import api from '../services/api';
import { startPolling } from '../services/polling';
import { formatDateTime } from '../utils/formatDate';

// Página Servidores (seção 4, item 2, p.2): somente consulta. O Debian é o único servidor gerenciado e selecionado;
// o host físico do laboratório aparece com sua função, sem ser alvo de operações administrativas.
const PANEL = 'bg-slate-800 rounded-xl border border-slate-700 p-4 md:p-5 min-w-0';
const BADGE = 'inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full border';
const TONE = {
  ok: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  falha: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  desconhecido: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  neutro: 'bg-slate-600/30 text-slate-200 border-slate-500'
};

function StateBadge({ tone, icon, label }) {
  return <span className={`${BADGE} ${TONE[tone]}`}><span aria-hidden="true">{icon}</span>{label}</span>;
}

function Field({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase font-semibold text-slate-400">{label}</dt>
      <dd className="text-sm text-slate-100 break-words">{children ?? '—'}</dd>
    </div>
  );
}

function formatUptime(totalSeconds) {
  const s = Math.max(0, Number(totalSeconds) || 0);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${d ? `${d}d ` : ''}${h}h ${m}m`;
}

function describeError(err) {
  if (err.response?.status === 403) return 'Seu perfil não consulta esta página.';
  if (err.response) return 'O console respondeu com erro ao consultar os servidores.';
  return 'Sem resposta do console nesta coleta.';
}

export default function ServersView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);

  useEffect(() => startPolling(
    async (signal, headers) => (await api.get('/servers', { signal, headers, timeout: 4900 })).data,
    result => { setData(result); setError(''); },
    err => setError(describeError(err)),
    setStale
  ), []);

  // Falta de resposta não é servidor desligado (seção 5, p.3): o estado passa a "desconhecido".
  const debianState = !data && !error ? { tone: 'neutro', icon: '…', label: 'CARREGANDO' }
    : stale ? { tone: 'desconhecido', icon: '?', label: 'DESCONHECIDO — SEM RESPOSTA HÁ 3 CICLOS' }
      : error ? { tone: 'desconhecido', icon: '?', label: 'SEM RESPOSTA NESTA COLETA' }
        : { tone: 'ok', icon: '●', label: 'COMUNICANDO' };

  const agent = data?.labHost?.agent;
  const agentState = !data ? { tone: 'neutro', icon: '…', label: 'CARREGANDO' }
    : stale ? { tone: 'desconhecido', icon: '?', label: 'DESCONHECIDO — CONSOLE SEM RESPOSTA' }
      : agent?.online === true ? { tone: 'ok', icon: '●', label: 'AGENTE DISPONÍVEL' }
        : agent?.online === false ? { tone: 'falha', icon: '✕', label: 'AGENTE INDISPONÍVEL' }
          : { tone: 'desconhecido', icon: '?', label: 'AINDA NÃO VERIFICADO' };

  const managed = data?.managed;
  const host = data?.labHost;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div className="min-w-0">
          <h2 className="text-lg md:text-xl font-bold text-slate-100 break-words">Servidores</h2>
          <p className="text-[11px] text-slate-500 font-mono">
            Somente consulta · polling 5 s · dados desatualizados após 3 ciclos sem resposta{data?.source ? ` · fonte: ${data.source}` : ''}
          </p>
        </div>
        {data && (
          <span className="self-start sm:self-auto text-[11px] md:text-xs text-slate-400 bg-slate-800 px-3 py-1 rounded-full border border-slate-700 whitespace-nowrap">
            Última coleta válida: {formatDateTime(data.collectedAt)}
          </span>
        )}
      </div>

      {stale && (
        <div role="alert" className="p-3 bg-amber-500/10 border border-amber-500/40 text-amber-300 rounded text-xs font-semibold">
          ⚠️ Dados desatualizados: o console não responde há 3 ciclos (15 s). Isso não confirma servidor desligado; o estado é desconhecido.
        </div>
      )}
      {error && !stale && <p role="status" className="text-xs text-amber-300">{error} Os últimos dados válidos continuam exibidos.</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className={`${PANEL} border-indigo-500/50`} aria-labelledby="srv-debian-title">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <Server aria-hidden="true" className="size-5 text-indigo-300 shrink-0" />
              <h3 id="srv-debian-title" className="text-sm md:text-base font-bold text-slate-200 break-words">
                {managed?.name || 'Debian'} — servidor gerenciado
              </h3>
            </div>
            <span className={`${BADGE} bg-indigo-500/20 text-indigo-300 border-indigo-500/30`}>
              <span aria-hidden="true">◉</span>SELECIONADO
            </span>
          </div>
          <div role="status" aria-live="polite" className="mb-4"><StateBadge {...debianState} /></div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Nome">{managed?.name}</Field>
            <Field label="Endereço IP"><span className="font-mono">{managed?.address}</span></Field>
            <Field label="Rede">{managed?.network}</Field>
            <Field label="Sistema">{managed?.os}{managed?.kernel ? ` · kernel ${managed.kernel}` : ''}</Field>
            <Field label="Tempo ligado">{managed ? formatUptime(managed.uptimeSeconds) : null}</Field>
            <Field label="Última coleta válida">{data ? formatDateTime(data.collectedAt) : null}</Field>
          </dl>
          <p className="text-xs text-slate-400 mt-4">{managed?.role}. Todas as operações administrativas do console atuam neste servidor.</p>
        </section>

        <section className={PANEL} aria-labelledby="srv-host-title">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <HardDrive aria-hidden="true" className="size-5 text-slate-300 shrink-0" />
              <h3 id="srv-host-title" className="text-sm md:text-base font-bold text-slate-200 break-words">
                {agent?.hostname || 'Host físico'} — host do laboratório virtual
              </h3>
            </div>
            <span className={`${BADGE} ${TONE.neutro}`}><span aria-hidden="true">○</span>NÃO SELECIONÁVEL</span>
          </div>
          <div role="status" aria-live="polite" className="mb-4"><StateBadge {...agentState} /></div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Identificação do host">{agent?.hostname}{agent?.platform ? ` (${agent.platform})` : ''}</Field>
            <Field label="Agente (rede administrativa)"><span className="font-mono">{host?.agentEndpoint}</span></Field>
            <Field label="Comunicação backend → agente">
              {agent?.online === true ? `Respondendo (verificado em ${formatDateTime(agent.checkedAt)})`
                : agent?.online === false ? `Sem resposta desde ${formatDateTime(agent.since)}`
                  : agent ? 'Ainda não verificada' : null}
            </Field>
            <Field label="Última coleta válida do agente">{agent?.lastOkAt ? formatDateTime(agent.lastOkAt) : agent ? 'Nenhuma desde o início do backend' : null}</Field>
            <Field label="VirtualBox">{agent?.vboxVersion}</Field>
            <Field label="Versão do agente">{agent?.agentVersion}</Field>
          </dl>
          <p className="text-xs text-slate-400 mt-4">
            {host?.role}. Não recebe operações administrativas do Debian; o laboratório é operado no módulo Laboratório.
            {agent?.online === false && ' Agente sem resposta não significa VMs desligadas.'}
          </p>
        </section>
      </div>
    </div>
  );
}
