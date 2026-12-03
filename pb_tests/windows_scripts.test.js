// Test keberadaan dan isi script Windows (native, tanpa Docker).
// Run: node pb_tests/windows_scripts.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');

function baca(rel) {
  return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
}

const files = [
  'windows/start.ps1',
  'windows/stop.ps1',
  'windows/install-service.ps1',
  'windows/backup.ps1',
  'windows/install-tunnel.ps1',
  'windows/setup-tunnel.ps1',
  'windows/open-firewall.ps1',
  'windows/README.md'
];
for (const f of files) {
  assert(fs.existsSync(path.join(__dirname, '..', f)), f + ' harus ada');
}

const start = baca('windows/start.ps1');
assert(start.includes('pocketbase.exe'));
assert(start.includes('.env'));
assert(start.includes('--dir='));
assert(start.includes('--publicDir='));
assert(start.includes('--hooksDir='));
assert(start.includes('--migrationsDir='));
assert(start.includes('--http=0.0.0.0:8090'));
assert(start.includes('Tee-Object'), 'log harus dicatat');

const stop = baca('windows/stop.ps1');
assert(stop.includes('MalahotspotPocketBase'));
assert(stop.includes('Stop-Process'));

const service = baca('windows/install-service.ps1');
assert(service.includes('Register-ScheduledTask'));
assert(service.includes('-AtLogOn'));
assert(service.includes('windows\\start.ps1'));

const backup = baca('windows/backup.ps1');
assert(backup.includes('Compress-Archive'));
assert(backup.includes('pb_data-'));
assert(backup.includes('daily'));
assert(backup.includes('weekly'));
assert(backup.includes('Select-Object -Skip 7'));
assert(backup.includes('Select-Object -Skip 4'));
assert(backup.includes('Stop-ScheduledTask'));
assert(backup.includes('Start-ScheduledTask'));

const tunnel = baca('windows/install-tunnel.ps1');
assert(tunnel.includes('TUNNEL_TOKEN'));
assert(tunnel.includes('service install'));
assert(tunnel.includes('localhost:8090'));

const setupTunnel = baca('windows/setup-tunnel.ps1');
assert(setupTunnel.includes('Read-Host -AsSecureString'), 'token tidak boleh dicetak');
assert(setupTunnel.includes('.env.tunnel'));
assert(setupTunnel.includes('install-tunnel.ps1'));
assert(setupTunnel.includes('ZeroFreeBSTR'));
assert(setupTunnel.includes('Get-Service'));

const firewall = baca('windows/open-firewall.ps1');
assert(firewall.includes('New-NetFirewallRule'));
assert(firewall.includes('8090'));

const guide = baca('windows/README.md');
assert(guide.includes('http://localhost:8090'));
assert(guide.includes('backup.ps1'));
assert(guide.includes('.env.tunnel'));

const readme = baca('README.md');
assert(readme.includes('windows/README.md'));

console.log('windows_scripts.test.js OK');
