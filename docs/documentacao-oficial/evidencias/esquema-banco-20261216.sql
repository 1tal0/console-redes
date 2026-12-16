CREATE TABLE users (
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT NOT NULL,
username TEXT UNIQUE NOT NULL,
password TEXT NOT NULL,
role TEXT CHECK(role IN ('admin', 'operador', 'leitor')) NOT NULL DEFAULT 'leitor',
created_at DATETIME DEFAULT CURRENT_TIMESTAMP
, permissions_json TEXT NOT NULL DEFAULT '[]', mailboxes_json TEXT NOT NULL DEFAULT '[]');
CREATE TABLE sqlite_sequence(name,seq);
CREATE TABLE audit_events (
id INTEGER PRIMARY KEY AUTOINCREMENT,
occurred_at TEXT NOT NULL,
actor_id INTEGER,
actor_username TEXT,
actor_role TEXT,
attempted_username TEXT,
module TEXT NOT NULL,
action TEXT NOT NULL,
resource TEXT,
outcome TEXT NOT NULL CHECK(outcome IN ('sucesso', 'parcial', 'falha', 'negado', 'interrompido')),
reason TEXT,
method TEXT NOT NULL,
http_status INTEGER,
duration_ms INTEGER NOT NULL,
source_ip TEXT
, correlation_id TEXT, diff_json TEXT);
CREATE INDEX audit_module_id ON audit_events (module, id);
CREATE INDEX audit_outcome_id ON audit_events (outcome, id);
CREATE TABLE service_config_versions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
service_name TEXT NOT NULL CHECK(service_name IN ('vsftpd', 'postfix', 'dovecot', 'ssh')),
version_number INTEGER NOT NULL CHECK(version_number > 0),
parameter_key TEXT NOT NULL,
previous_value TEXT,
applied_value TEXT,
backup_path TEXT,
status TEXT NOT NULL CHECK(status IN ('applied', 'reverted', 'failed')),
created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
UNIQUE(service_name, version_number)
);
CREATE TABLE dns_zone_versions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete', 'restore')),
status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
backup TEXT,
before_snapshot TEXT,
after_snapshot TEXT,
forward_serial INTEGER,
reverse_serial INTEGER
);
CREATE TABLE dhcp_config_versions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
operation TEXT NOT NULL CHECK(operation IN ('create', 'update', 'delete', 'restore')),
status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
backup TEXT,
configuration TEXT
);
CREATE TABLE ntp_config_versions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
operation TEXT NOT NULL CHECK(operation IN ('create', 'delete', 'restore')),
status TEXT NOT NULL CHECK(status IN ('applied', 'failed')),
created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
backup TEXT,
sources TEXT
);
CREATE TABLE dns_operations (
id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, backup TEXT, operation_key TEXT UNIQUE,
request_id TEXT, signature TEXT, response TEXT,
status TEXT NOT NULL CHECK(status IN ('running','unknown','applied','failed')),
before_snapshot TEXT, after_snapshot TEXT, forward_serial INTEGER, reverse_serial INTEGER
);
CREATE UNIQUE INDEX dns_request ON dns_operations(created_by,request_id);
CREATE UNIQUE INDEX dns_one_active ON dns_operations ((1))
WHERE status IN ('running','unknown');
CREATE TABLE ntp_operations (
id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, created_by TEXT NOT NULL,
created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, backup TEXT, operation_key TEXT UNIQUE,
request_id TEXT, signature TEXT, response TEXT,
status TEXT NOT NULL CHECK(status IN ('running','unknown','applied','failed')),
sources TEXT
);
CREATE UNIQUE INDEX ntp_request ON ntp_operations(created_by,request_id);
CREATE UNIQUE INDEX ntp_one_active ON ntp_operations ((1))
WHERE status IN ('running','unknown');
CREATE TABLE auth_sessions (
id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL,
last_activity INTEGER NOT NULL
);
CREATE INDEX auth_sessions_user ON auth_sessions(user_id);
CREATE TABLE login_limits (
source TEXT PRIMARY KEY, starts_at INTEGER NOT NULL, attempts INTEGER NOT NULL
);
CREATE TRIGGER revoke_on_user_change
AFTER UPDATE OF password, username, role ON users
WHEN NEW.password <> OLD.password OR NEW.username <> OLD.username OR NEW.role <> OLD.role
BEGIN DELETE FROM auth_sessions WHERE user_id = OLD.id; END;
CREATE TRIGGER revoke_on_user_delete AFTER DELETE ON users
BEGIN DELETE FROM auth_sessions WHERE user_id = OLD.id; END;
CREATE TABLE audit_retention_window (cutoff TEXT NOT NULL);
CREATE INDEX audit_correlation ON audit_events (correlation_id);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events é somente inserção'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
WHEN (SELECT COUNT(*) FROM audit_retention_window WHERE OLD.occurred_at < cutoff) = 0
BEGIN SELECT RAISE(ABORT, 'audit_events é somente inserção'); END;
CREATE TABLE lab_instances (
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
);
CREATE INDEX lab_instances_owner ON lab_instances(owner_id, state);
CREATE TABLE lab_tasks (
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
);
CREATE UNIQUE INDEX lab_tasks_request ON lab_tasks(owner_id, request_id)
WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX lab_tasks_one_active ON lab_tasks(instance_id)
WHERE state IN ('requested','running','unknown');
CREATE TABLE lab_reservations (
id INTEGER PRIMARY KEY AUTOINCREMENT,
operation_id TEXT NOT NULL,
instance_id TEXT NOT NULL REFERENCES lab_instances(id),
owner_id INTEGER,
vcpu INTEGER NOT NULL,
ram_mb INTEGER NOT NULL,
state TEXT NOT NULL CHECK(state IN ('reserved','committed','released')),
created_at TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE lab_transitions (
id INTEGER PRIMARY KEY AUTOINCREMENT,
instance_id TEXT NOT NULL REFERENCES lab_instances(id),
from_state TEXT,
to_state TEXT NOT NULL,
at TEXT NOT NULL,
correlation_id TEXT,
actor TEXT,
reason TEXT
);
CREATE INDEX lab_transitions_instance ON lab_transitions(instance_id, id);
CREATE TABLE lab_quotas (
user_id INTEGER PRIMARY KEY,
max_vms INTEGER NOT NULL CHECK(max_vms BETWEEN 0 AND 10),
max_vcpu INTEGER NOT NULL CHECK(max_vcpu BETWEEN 0 AND 16),
max_ram_mb INTEGER NOT NULL CHECK(max_ram_mb BETWEEN 0 AND 65536),
updated_by TEXT NOT NULL,
updated_at TEXT NOT NULL
);
CREATE TABLE operations (
id TEXT PRIMARY KEY,
correlation_id TEXT,
idempotency_key TEXT,
actor_id INTEGER,
actor_username TEXT,
resource_type TEXT NOT NULL,
resource_id TEXT NOT NULL,
action TEXT NOT NULL,
state TEXT NOT NULL CHECK(state IN ('requested','running','succeeded','failed','unknown')),
params_sanitized TEXT,
result TEXT,
error TEXT,
requested_at TEXT NOT NULL,
started_at TEXT,
finished_at TEXT,
duration_ms INTEGER
);
CREATE UNIQUE INDEX operations_idempotency
ON operations(actor_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX operations_one_active
ON operations(resource_type, resource_id) WHERE state IN ('requested','running','unknown');
CREATE INDEX operations_resource ON operations(resource_type, resource_id, requested_at);
