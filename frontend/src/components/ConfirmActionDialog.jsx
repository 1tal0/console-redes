import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

// Confirmação única para ações que alteram serviços ou VMs (seção 4, p.2):
// mostra servidor, alvo, ação e consequência; acessível por teclado (foco preso, Esc cancela).
export const CONSEQUENCES = {
  start: 'O serviço será iniciado e o estado real será consultado em seguida.',
  stop: 'O serviço ficará PARADO até que alguém o inicie novamente. Conexões ativas serão encerradas.',
  restart: 'O serviço ficará indisponível por alguns segundos e voltará sozinho. Conexões ativas serão interrompidas.',
  vmStart: 'A VM será ligada em modo headless; CPU e memória serão reservadas novamente.',
  vmStop: 'O desligamento ACPI será solicitado ao convidado; programas abertos no desktop serão encerrados. O disco é preservado.',
  vmDelete: 'A VM e o disco dela serão APAGADOS do host. Arquivos dentro do desktop serão perdidos. A imagem-base não é afetada.'
};

export function ConfirmActionDialog({ open, server = 'Debian-Server (192.168.100.10)', target, action, consequence, danger = false, onConfirm, onCancel }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    cancelRef.current?.focus();
    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); onCancel(); }
      if (event.key === 'Tab') {
        const focusable = dialogRef.current?.querySelectorAll('button');
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body"
        className="w-full max-w-md rounded-xl border border-slate-600 bg-slate-800 p-5 text-slate-100 shadow-xl">
        <h2 id="confirm-title" className="flex items-center gap-2 text-base font-bold">
          <AlertTriangle aria-hidden="true" className={`size-5 ${danger ? 'text-rose-400' : 'text-amber-300'}`} />
          Confirmar: {action}
        </h2>
        <dl id="confirm-body" className="mt-4 space-y-2 text-sm">
          <div><dt className="text-xs uppercase text-slate-400">Servidor</dt><dd className="font-mono">{server}</dd></div>
          <div><dt className="text-xs uppercase text-slate-400">Alvo</dt><dd className="font-mono [overflow-wrap:anywhere]">{target}</dd></div>
          <div><dt className="text-xs uppercase text-slate-400">Consequência</dt><dd>{consequence}</dd></div>
        </dl>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel}
            className="min-h-11 rounded border border-slate-500 px-4 text-sm font-semibold hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-400">
            Cancelar
          </button>
          <button type="button" onClick={onConfirm}
            className={`min-h-11 rounded px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-indigo-400 ${danger ? 'bg-rose-600 hover:bg-rose-500' : 'bg-indigo-600 hover:bg-indigo-500'}`}>
            {action}
          </button>
        </div>
      </div>
    </div>
  );
}

// Uso: const { confirm, dialog } = useConfirmAction(); if (!(await confirm({...}))) return; ... render {dialog}
export function useConfirmAction() {
  const [state, setState] = useState(null);
  const confirm = useCallback(options => new Promise(resolve => setState({ ...options, resolve })), []);
  const close = useCallback(value => {
    setState(current => { current?.resolve(value); return null; });
  }, []);
  const dialog = (
    <ConfirmActionDialog open={Boolean(state)} {...(state || {})}
      onConfirm={() => close(true)} onCancel={() => close(false)} />
  );
  return { confirm, dialog };
}
