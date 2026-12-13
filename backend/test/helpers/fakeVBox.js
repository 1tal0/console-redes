// VBoxManage simulado em memória, apenas para testes automatizados (seção 11: mocks para isolamento).
const crypto = require('node:crypto');

function createFakeVBox({ bootIp = n => `192.168.100.${110 + n}` } = {}) {
  const vms = new Map();
  let counter = 0;
  const calls = [];
  const hooks = {};
  const mac = () => `080027${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  vms.set('BASE-LINUX-v1', { uuid: crypto.randomUUID(), state: 'poweroff', cpus: 1, memory: 2048, mac1: '080027A1BE6A', props: {}, snapshot: 'v1.0.0' });
  vms.set('Debian-Server', { uuid: crypto.randomUUID(), state: 'running', cpus: 1, memory: 2048, mac1: '0800277D1EAD', props: {} });

  async function runVBox(args) {
    calls.push(args);
    if (hooks.before) await hooks.before(args);
    const [cmd, name] = args;
    const vm = vms.get(name);
    const out = stdout => ({ stdout, stderr: '' });
    const missing = () => { throw new Error(`VBoxManage ${cmd}: VM ${name} não encontrada`); };
    switch (cmd) {
      case '--version': return out('7.2.16r174877\n');
      case 'list':
        return out([...vms].filter(([, v]) => name === 'vms' || v.state === 'running')
          .map(([n, v]) => `"${n}" {${v.uuid}}`).join('\n'));
      case 'showvminfo':
        if (!vm) missing();
        return out([`name="${name}"`, `UUID="${vm.uuid}"`, `VMState="${vm.state}"`, `cpus=${vm.cpus}`, `memory=${vm.memory}`,
          `macaddress1="${vm.mac1}"`, vm.snapshot ? `SnapshotName="${vm.snapshot}"` : ''].join('\n'));
      case 'guestproperty': {
        const target = vms.get(args[2]);
        if (!target) throw new Error('VM não encontrada');
        if (name === 'enumerate') return out(Object.entries(target.props).map(([k, v]) => `${k} = '${v}' @ 2026-12-13T00:00:00Z, flags=`).join('\n'));
        if (name === 'set') { target.props[args[3]] = args[4]; return out(''); }
        if (name === 'delete') { delete target.props[args[3]]; return out(''); }
        return out('');
      }
      case 'clonevm': {
        const base = vms.get(name);
        const newName = args[args.indexOf('--name') + 1];
        if (!base) missing();
        if (vms.has(newName)) throw new Error('já existe');
        vms.set(newName, { uuid: crypto.randomUUID(), state: 'poweroff', cpus: base.cpus, memory: base.memory, mac1: mac(), props: {} });
        return out('');
      }
      case 'modifyvm': {
        if (!vm) missing();
        vm.cpus = Number(args[args.indexOf('--cpus') + 1]);
        vm.memory = Number(args[args.indexOf('--memory') + 1]);
        vm.mac1 = mac();
        return out('');
      }
      case 'startvm': {
        if (!vm) missing();
        vm.state = 'running';
        counter += 1;
        // Simula o primeiro boot do convidado (lab-firstboot.service).
        vm.props['/Lab/FirstbootDone'] = '1';
        vm.props['/VirtualBox/GuestInfo/Net/0/V4/IP'] = bootIp(counter);
        vm.guestHostname = vm.props['/Lab/Hostname'];
        vm.machineId = crypto.randomBytes(16).toString('hex');
        return out('');
      }
      case 'controlvm':
        if (!vm) missing();
        vm.state = 'poweroff';
        return out('');
      case 'unregistervm':
        if (!vm) missing();
        vms.delete(name);
        return out('');
      case 'metrics':
        if (name === 'query') {
          const target = args[2];
          return out(`Object Metric Values\n${target} CPU/Load/User 4.00%\n${target} RAM/Usage/Used 1048576 kB\n${target} Guest/RAM/Usage/Total 1000000 kB\n${target} Guest/RAM/Usage/Free 400000 kB\n`);
        }
        return out('');
      default:
        throw new Error(`comando não simulado: ${cmd}`);
    }
  }
  return { runVBox, vms, calls, hooks };
}

module.exports = { createFakeVBox };
