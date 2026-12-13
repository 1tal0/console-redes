import React, { useEffect, useState } from 'react';
import api from '../services/api';
import { formatDateTime } from '../utils/formatDate';
import { configRequest } from '../services/configRequest';
import { useConfirmAction } from './ConfirmActionDialog';

const SERVICES = {
  vsftpd: ['vsftpd (FTP)', 'Limite de conexões simultâneas ao servidor FTP.'],
  postfix: ['Postfix (SMTP)', 'Tamanho máximo de uma mensagem, em bytes.'],
  dovecot: ['Dovecot (IMAP)', 'Limite de conexões IMAP simultâneas por usuário e IP.'],
  ssh: ['OpenSSH', 'Número máximo de tentativas de autenticação por conexão.']
};
const VERSION_STATUS = { applied: 'Aplicada', reverted: 'Restauração', failed: 'Falhou' };
const BUTTON = 'rounded border border-slate-600 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700 disabled:opacity-50';
const REQUEST_TIMEOUT = 370000;

function displayValue(value) {
  return value ?? 'Indisponível';
}

function displayDate(value) {
  // CURRENT_TIMESTAMP do SQLite é UTC.
  return formatDateTime(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(' ', 'T') + 'Z'
    : value);
}

function describeState(state) {
  return state ? [state.activeState, state.subState].filter(Boolean).join(' / ') : 'Indisponível';
}

export default function ServiceConfigPanel({ serviceName, userRole }) {
  return <ConfigPanel key={serviceName} serviceName={serviceName} userRole={userRole} />;
}

function ConfigPanel({ serviceName, userRole }) {
  const [name, description] = SERVICES[serviceName];
  const { confirm, dialog } = useConfirmAction();
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState('');
  const [cursor, setCursor] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState('');
  const [working, setWorking] = useState('');
  const [feedback, setFeedback] = useState(null);
  const canEdit = userRole === 'admin';
  const url = `/configs/${serviceName}`;

  useEffect(() => {
    const controller = new AbortController();
    api.get(url, {
      params: { before: cursor },
      signal: controller.signal,
      timeout: REQUEST_TIMEOUT
    }).then(({ data: result }) => {
      if (controller.signal.aborted) return;
      setData(previous => ({
        ...result,
        versions: cursor ? [...previous.versions, ...result.versions] : result.versions
      }));
      if (!cursor) setDraft(result.value == null ? '' : String(result.value));
    }).catch(error => {
      if (!controller.signal.aborted) {
        setReadError(error.response?.data?.error || 'Não foi possível consultar a configuração.');
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [url, cursor, refresh]);

  function read(before = null) {
    setLoading(true);
    setReadError('');
    setCursor(before);
    setRefresh(previous => previous + 1);
  }

  const parameter = data?.parameter;
  const value = Number(draft);
  const isValid = Boolean(parameter && /^\d+$/.test(draft) && Number.isSafeInteger(value)
    && value >= parameter.min && value <= parameter.max);
  const busy = loading || Boolean(working);

  async function mutate(version) {
    if (!canEdit || busy || (!version && (!isValid || data.readError))) return;
    const desired = version ? version.previous_value : value;
    const consequence = version
      ? `O arquivo completo salvo antes da versão #${version.version_number} será restaurado.`
      : 'O novo valor será gravado no arquivo de configuração.';
    if (!(await confirm({
      server: 'Debian-Server (192.168.100.10)',
      target: `${name} · ${data.parameter.key}: ${displayValue(data.value)} → ${displayValue(desired)}`,
      action: version ? 'Restaurar configuração' : 'Aplicar configuração',
      consequence: `${consequence} O estado atual será salvo em backup, a sintaxe será validada antes da aplicação e o serviço será recarregado ou reiniciado (breve indisponibilidade).${serviceName === 'ssh' ? ' Em seguida, uma nova conexão SSH por chave é testada; se falhar, a versão anterior é restaurada.' : ''}`
    }))) return;

    setFeedback(null);
    setWorking(version ? 'Restaurando e validando a configuração…' : 'Aplicando e validando a configuração…');
    try {
      const options = { timeout: REQUEST_TIMEOUT };
      const { data: result } = version
        ? await configRequest({ method: 'post', url: `${url}/restore/${version.id}`, ...options })
        : await configRequest({ method: 'put', url, data: { value }, ...options });
      setFeedback({
        success: true,
        text: `Concluído. Versão #${result.version.version_number} registrada. Estado verificado: ${describeState(result.state)}.${result.newConnectionVerified ? ' Nova conexão SSH por chave confirmada.' : ''}`
      });
    } catch (error) {
      const { error: message, versionId } = error.response?.data || {};
      const rejectedConfig = error.response?.status === 400 && versionId
        && /configuração não (passou na validação|produziu o valor solicitado)/i.test(message || '');
      setFeedback({
        success: false,
        text: rejectedConfig
          ? `Falha. A configuração anterior foi restaurada automaticamente. ${message}`
          : message || 'Falha de comunicação. Consulte o estado e o histórico antes de tentar novamente.'
      });
    } finally {
      read();
      setWorking('');
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-800 p-4 md:p-5">
      {dialog}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-slate-100">{name}</h2>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => read()}>Atualizar</button>
      </header>
      {!canEdit && <p className="text-sm text-slate-300">Somente leitura. Alterações e restaurações exigem perfil administrador.</p>}
      {(working || loading) && <p role="status" className="text-sm text-indigo-300">{working || 'Carregando configuração e histórico…'}</p>}
      {readError && <p role="alert" className="text-sm text-red-300">{readError}</p>}
      {feedback && <p role={feedback.success ? 'status' : 'alert'} className={feedback.success ? 'text-sm text-emerald-300' : 'text-sm text-red-300'}>{feedback.text}</p>}

      {data && (
        <>
          <dl className="grid gap-3 rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-slate-400">Parâmetro</dt><dd className="break-all font-mono">{parameter.key}</dd></div>
            <div><dt className="text-slate-400">Valor atual</dt><dd>{displayValue(data.value)}</dd></div>
            <div><dt className="text-slate-400">Faixa permitida</dt><dd>{parameter.min} a {parameter.max}</dd></div>
            <div><dt className="text-slate-400">Estado do serviço</dt><dd>{describeState(data.state)}</dd></div>
          </dl>
          {data.readError && <p role="alert" className="text-sm text-amber-300">{data.readError}</p>}
          {serviceName === 'postfix' && (
            <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm">
              <h3 className="font-semibold">Fila de mensagens <code className="text-xs text-slate-400">postqueue -p</code></h3>
              <p className="mt-1 text-slate-300">{!data.queue || data.queue.unavailable
                ? 'Resumo da fila indisponível.'
                : `${data.queue.requests} mensagem(ns) · ${data.queue.sizeKiB} KiB`}</p>
            </div>
          )}
          {canEdit && (
            <form className="flex flex-wrap items-end gap-3" noValidate onSubmit={event => {
              event.preventDefault();
              void mutate();
            }}>
              <label className="flex flex-col gap-1 text-sm text-slate-300">
                Novo valor
                <input
                  type="number" min={parameter.min} max={parameter.max} step={1}
                  value={draft} onChange={event => setDraft(event.target.value)}
                  aria-invalid={Boolean(draft && !isValid)}
                  disabled={busy || Boolean(data.readError || readError)}
                  className="w-44 rounded border border-slate-600 bg-slate-900 px-3 py-2 text-slate-100"
                />
              </label>
              <button type="submit" className={BUTTON} disabled={busy || !isValid || Boolean(data.readError || readError)}>
                Aplicar configuração
              </button>
              {draft && !isValid && <p className="w-full text-xs text-amber-300">Informe um inteiro de {parameter.min} a {parameter.max}.</p>}
            </form>
          )}
          <h3 className="font-semibold text-slate-100">Histórico de versões</h3>
          {data.versions.length === 0 ? (
            <p className="text-sm text-slate-400">Nenhuma versão registrada.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-700 bg-slate-900">
              <table className="w-full text-left text-sm [&_th]:p-3 [&_td]:p-3">
                <thead className="text-slate-300"><tr>
                  {['Versão', 'Parâmetro', 'Anterior → Aplicado', 'Autor', 'Data e hora', 'Status', ...(canEdit ? ['Ações'] : [])]
                    .map(label => <th key={label} scope="col">{label}</th>)}
                </tr></thead>
                <tbody>
                  {data.versions.map(version => (
                    <tr key={version.id} className="border-t border-slate-700">
                      <td>#{version.version_number}</td>
                      <td><code>{version.parameter_key}</code></td>
                      <td>{displayValue(version.previous_value)} → {displayValue(version.applied_value)}</td>
                      <td>{version.created_by}</td>
                      <td className="whitespace-nowrap">{displayDate(version.created_at)}</td>
                      <td>{VERSION_STATUS[version.status] || version.status}</td>
                      {canEdit && <td>
                        {['applied', 'reverted'].includes(version.status) && (
                          <button type="button" className={BUTTON} disabled={busy} onClick={() => void mutate(version)}>
                            Restaurar esta versão
                          </button>
                        )}
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.nextBefore && <button type="button" className={BUTTON} disabled={busy}
            onClick={() => read(data.nextBefore)}>Carregar versões anteriores</button>}
        </>
      )}
    </section>
  );
}
