// Persistência do laboratório no SQLite (substitui data/lab-state.json).
const fs = require('node:fs');
const path = require('node:path');

async function createLabSchema({ run, get, all }, legacyStatePath) {
  await run(`CREATE TABLE IF NOT EXISTS lab_instances (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    uuid TEXT,
    owner_id INTEGER,
    owner_username TEXT NOT NULL,
    requested_by TEXT NOT NULL,
    image_id TEXT NOT NULL,
    image_version TEXT NOT NULL,
    profile_id TEXT NOT NULL,
    vcpu INTEGER NOT NULL,
    ram_mb INTEGER NOT NULL,
    disk_gb INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL,
    hostname TEXT,
    guest_user TEXT,
    credential_enc TEXT,
    mac TEXT,
    ip TEXT,
    rdp_ready INTEGER NOT NULL DEFAULT 0,
    ttl_minutes INTEGER NOT NULL,
    expires_at TEXT,
    ready_seconds INTEGER,
    agent_seen_at TEXT,
    error TEXT,
    waiting_reason TEXT,
    closure_type TEXT,
    closed_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    available_at TEXT,
    deleted_at TEXT
  )`);
  await run('CREATE INDEX IF NOT EXISTS lab_instances_owner ON lab_instances(owner_id, state)');
  await run(`CREATE TABLE IF NOT EXISTS lab_tasks (
    id TEXT PRIMARY KEY,
    operation_id TEXT NOT NULL UNIQUE,
    request_id TEXT,
    owner_id INTEGER,
    instance_id TEXT NOT NULL REFERENCES lab_instances(id),
    type TEXT NOT NULL CHECK(type IN ('provision','start','stop','delete')),
    step TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('requested','running','succeeded','failed','unknown')),
    attempts INTEGER NOT NULL DEFAULT 0,
    actor_username TEXT NOT NULL,
    correlation_id TEXT,
    created_at TEXT NOT NULL,
    started_at TEXT,
    step_started_at TEXT,
    finished_at TEXT,
    error TEXT
  )`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS lab_tasks_request ON lab_tasks(owner_id, request_id)
    WHERE request_id IS NOT NULL`);
  await run(`CREATE UNIQUE INDEX IF NOT EXISTS lab_tasks_one_active ON lab_tasks(instance_id)
    WHERE state IN ('requested','running','unknown')`);
  await run(`CREATE TABLE IF NOT EXISTS lab_reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation_id TEXT NOT NULL,
    instance_id TEXT NOT NULL REFERENCES lab_instances(id),
    owner_id INTEGER,
    vcpu INTEGER NOT NULL,
    ram_mb INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('reserved','committed','released')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await run(`CREATE TABLE IF NOT EXISTS lab_transitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    instance_id TEXT NOT NULL REFERENCES lab_instances(id),
    from_state TEXT,
    to_state TEXT NOT NULL,
    at TEXT NOT NULL,
    correlation_id TEXT,
    actor TEXT,
    reason TEXT
  )`);
  await run('CREATE INDEX IF NOT EXISTS lab_transitions_instance ON lab_transitions(instance_id, id)');
  await run(`CREATE TABLE IF NOT EXISTS lab_quotas (
    user_id INTEGER PRIMARY KEY,
    max_vms INTEGER NOT NULL CHECK(max_vms BETWEEN 0 AND 10),
    max_vcpu INTEGER NOT NULL CHECK(max_vcpu BETWEEN 0 AND 16),
    max_ram_mb INTEGER NOT NULL CHECK(max_ram_mb BETWEEN 0 AND 65536),
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  await importLegacyState({ run, get }, legacyStatePath);
}

// Migração do estado em JSON da versão anterior. Instâncias não encerradas entram como
// UNKNOWN para que a reconciliação consulte o VirtualBox antes de qualquer ação.
async function importLegacyState({ run, get }, legacyStatePath) {
  if (!legacyStatePath || !fs.existsSync(legacyStatePath)) return;
  const { count } = await get('SELECT COUNT(*) AS count FROM lab_instances');
  let state;
  try {
    state = JSON.parse(fs.readFileSync(legacyStatePath, 'utf8'));
  } catch {
    return;
  }
  if (count === 0) {
    const now = new Date().toISOString();
    for (const vm of state.instances || []) {
      if (!vm?.id || !vm.instanceName) continue;
      const closed = vm.state === 'DELETED';
      await run(`INSERT OR IGNORE INTO lab_instances (id, name, uuid, owner_username, requested_by, image_id,
        image_version, profile_id, vcpu, ram_mb, state, ttl_minutes, expires_at, error, closure_type, closed_by,
        created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, 'legado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [vm.id, vm.instanceName, vm.uuid ?? null, vm.ownerUsername || 'desconhecido', vm.requestedBy || 'legado',
        vm.baseImage || 'BASE-LINUX-v1', vm.profileId || 'micro', Number(vm.cpus) || 1, Number(vm.memoryMb) || 1024,
        closed ? 'DELETED' : 'UNKNOWN', Number(vm.ttlMinutes) || 60, vm.expiresAt ?? null, vm.error ?? null,
        closed ? vm.closureType || 'UNKNOWN' : null, vm.closedBy ?? null, vm.createdAt || now, now,
        closed ? vm.closedAt || vm.updatedAt || now : null]);
    }
  }
  fs.renameSync(legacyStatePath, `${legacyStatePath}.migrado-${Date.now()}`);
}

function legacyStatePathDefault() {
  return process.env.VDI_STATE_PATH || path.join(__dirname, '..', 'data', 'lab-state.json');
}

module.exports = { createLabSchema, legacyStatePathDefault };
