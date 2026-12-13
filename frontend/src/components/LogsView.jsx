import React, { useEffect, useState } from 'react';
import api from '../services/api';
import LogViewer from './LogViewer';

export default function LogsView({ userRole }) {
  const [sources, setSources] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/logs/sources').then(({ data }) => setSources(data.sources)).catch(err => setError(err.response?.data?.error || 'Falha ao listar as fontes de log.'));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg md:text-xl font-bold text-slate-100">Logs do Servidor</h2>
        <p className="text-[11px] md:text-xs text-slate-400">
          Journal do systemd e arquivos do Apache no Debian, com filtros por período, prioridade e texto e paginação por cursor.
          {userRole === 'leitor' && ' Perfil leitor: fontes Apache e FTP.'}
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {sources.length > 0 && <div className="bg-slate-800 rounded-xl border border-slate-700 p-4 md:p-5"><LogViewer sources={sources} title="Logs do servidor" /></div>}
    </div>
  );
}
