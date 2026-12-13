// Estados mínimos do laboratório (seção 8.3.1, item 8, p.8) e transições permitidas.
const STATES = {
  REQUESTED: 'solicitada',
  CREATING: 'em criação',
  STARTING: 'iniciando',
  AVAILABLE: 'disponível',
  STOPPED: 'desligada',
  DELETING: 'em exclusão',
  DELETED: 'excluída',
  FAILED: 'falha',
  UNKNOWN: 'resultado desconhecido'
};

const TRANSITIONS = {
  REQUESTED: ['CREATING', 'DELETED', 'FAILED', 'UNKNOWN'],
  CREATING: ['STARTING', 'FAILED', 'UNKNOWN', 'DELETING'],
  STARTING: ['AVAILABLE', 'STOPPED', 'FAILED', 'UNKNOWN', 'DELETING'],
  AVAILABLE: ['STARTING', 'STOPPED', 'UNKNOWN', 'DELETING'],
  STOPPED: ['STARTING', 'DELETING', 'UNKNOWN'],
  UNKNOWN: ['REQUESTED', 'CREATING', 'STARTING', 'AVAILABLE', 'STOPPED', 'FAILED', 'DELETING', 'DELETED'],
  FAILED: ['DELETING', 'DELETED'],
  DELETING: ['DELETED', 'FAILED', 'UNKNOWN'],
  DELETED: []
};

// Estados que ocupam CPU/RAM reservadas e estados que ainda ocupam disco/quota de instâncias.
const COMPUTE_STATES = ['REQUESTED', 'CREATING', 'STARTING', 'AVAILABLE', 'UNKNOWN', 'DELETING'];
const TERMINAL_STATES = ['DELETED', 'FAILED'];

function assertTransition(from, to) {
  if (from === to) return false;
  if (!TRANSITIONS[from]?.includes(to)) {
    throw Object.assign(new Error(`Transição inválida: ${from} → ${to}.`), { status: 409 });
  }
  return true;
}

module.exports = { STATES, TRANSITIONS, COMPUTE_STATES, TERMINAL_STATES, assertTransition };
