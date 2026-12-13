import React from 'react';

// Quatro estados distintos (seção 5, p.3), comunicados por texto e símbolo, além da cor.
export const SERVICE_STATE = {
  ativo: { icon: '●', label: 'ATIVO', tone: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
  inativo: { icon: '○', label: 'INATIVO', tone: 'bg-slate-600/30 text-slate-200 border-slate-500' },
  falha: { icon: '✕', label: 'FALHA', tone: 'bg-rose-500/20 text-rose-300 border-rose-500/30' },
  'em transição': { icon: '⟳', label: 'EM TRANSIÇÃO', tone: 'bg-sky-500/20 text-sky-300 border-sky-500/30' },
  desconhecido: { icon: '?', label: 'DESCONHECIDO', tone: 'bg-amber-500/20 text-amber-300 border-amber-500/30' }
};

export function ServiceStateBadge({ state }) {
  const view = SERVICE_STATE[state] || SERVICE_STATE.desconhecido;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full border ${view.tone}`}>
      <span aria-hidden="true">{view.icon}</span>{view.label}
    </span>
  );
}

export default function ServiceCards({ services }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
      {Object.entries(services).map(([serviceName, info]) => (
        <div key={serviceName} className="bg-slate-900/60 p-3 rounded-lg border border-slate-700/50 flex flex-col items-center min-w-0 text-center">
          <span className="text-xs font-mono text-slate-400 uppercase mb-2 break-all">{serviceName}</span>
          <ServiceStateBadge state={info.state} />
          <span className="text-[11px] md:text-[10px] text-slate-500 mt-1 font-mono break-all">{info.activeState}/{info.subState}</span>
        </div>
      ))}
    </div>
  );
}
