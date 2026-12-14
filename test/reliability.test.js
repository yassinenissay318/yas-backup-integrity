import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { backupManifestPath, createBackupManifest, verifyBackupManifest } from '../src/backup-checksum.js';

function setup(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'integrity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'private sample.bak');
  fs.writeFileSync(file, 'abc');
  return [file, backupManifestPath(file)];
}

// The test runner isolates test files. Always restore the built-in before leaving the test.
function inject(t, method, replacement, run) {
  const hook = t.mock.method(fs, method, replacement);
  syncBuiltinESMExports();
  try { return run(); }
  finally { hook.mock.restore(); syncBuiltinESMExports(); }
}

test('retries short writes until the entire JSON is on disk', t => {
  const [file] = setup(t);
  const write = fs.writeSync;
  inject(t, 'writeSync', (fd, buffer, start, n) => write(fd, buffer, start, Math.min(7, n), null),
    () => createBackupManifest(file));
  assert.equal(verifyBackupManifest(file).manifest, 'verified');
});

test('a stalled write fails, removes partial output and permits retry', t => {
  const [file, manifest] = setup(t);
  const write = fs.writeSync;
  let calls = 0;
  inject(t, 'writeSync', (fd, buffer, start) => {
    if (++calls > 2) throw new Error('unexpected retry after stalled write');
    return calls === 1 ? write(fd, buffer, start, 8, null) : 0;
  }, () => assert.throws(() => createBackupManifest(file), { code: 'EIO' }));
  assert.equal(calls, 2);
  assert.equal(fs.existsSync(manifest), false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'abc');
  createBackupManifest(file);
  assert.equal(verifyBackupManifest(file).bytes, 3);
});

test('sync failure leaves no successful manifest behind', t => {
  const [file, manifest] = setup(t);
  inject(t, 'fsyncSync', () => { throw new Error('sync failure'); },
    () => assert.throws(() => createBackupManifest(file), /sync failure/));
  assert.equal(fs.existsSync(manifest), false);
  assert.equal(fs.readFileSync(file, 'utf8'), 'abc');
});

test('size change during hashing aborts creation', t => {
  const [file, manifest] = setup(t);
  const read = fs.readSync;
  let changed = false;
  inject(t, 'readSync', (...args) => {
    const n = read(...args);
    if (!changed) { changed = true; fs.appendFileSync(file, 'd'); }
    return n;
  }, () => assert.throws(() => createBackupManifest(file), { code: 'ECHANGED' }));
  assert.equal(fs.existsSync(manifest), false);
});

test('invalid UTF-8 is rejected even in unused metadata', t => {
  const [file, manifest] = setup(t);
  createBackupManifest(file);
  const data = fs.readFileSync(manifest);
  const offset = data.indexOf(Buffer.from('"createdAt": "'));
  assert.ok(offset > 0);
  data[offset + 14] = 0xff;
  fs.writeFileSync(manifest, data);
  assert.throws(() => verifyBackupManifest(file), /encoding/);
});

test('manifest fields and exact 4096-byte boundary', t => {
  const [file, manifest] = setup(t);
  createBackupManifest(file);
  const data = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const json = JSON.stringify(data);
  fs.writeFileSync(manifest, json.padEnd(4096, ' '));
  assert.equal(verifyBackupManifest(file).bytes, 3);
  fs.appendFileSync(manifest, ' ');
  assert.throws(() => verifyBackupManifest(file), /size limit/);
  for (const patch of [{ bytes: 0 }, { bytes: '3' }, { bytes: -1 }, { bytes: 3.1 },
    { bytes: 2 ** 53 }, { format: 'v0' }, { sha256: 'a'.repeat(64) }, { sha256: data.sha256.toUpperCase() }]) {
    fs.writeFileSync(manifest, JSON.stringify({ ...data, ...patch }));
    assert.throws(() => verifyBackupManifest(file, { required: false }));
  }
});

test('a directory cannot be used as a backup', t => {
  const [file] = setup(t);
  fs.rmSync(file);
  fs.mkdirSync(file);
  assert.throws(() => createBackupManifest(file));
});

test('backup symlink cannot be followed on Linux', {skip: process.platform !== 'linux'}, t => {
  const [file] = setup(t);
  fs.symlinkSync(file, file + '.link');
  assert.throws(() => createBackupManifest(file + '.link'), { code: 'ELOOP' });
});

test('CLI reports no local paths or malformed input, and rejects extra arguments', t => {
  const [file, manifest] = setup(t);
  const run = (...args) => spawnSync(process.execPath, ['src/cli.js', ...args], { encoding: 'utf8' });
  assert.equal(run('verify', file, 'extra').status, 2);
  for (const contents of [null, 'PRIVATE-MARKER']) {
    if (contents) fs.writeFileSync(manifest, contents);
    const result = run('verify', file);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
    assert.doesNotMatch(result.stderr, /private sample|PRIVATE-MARKER|integrity-/);
  }
});
