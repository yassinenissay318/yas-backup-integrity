import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, symlinkSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { backupManifestPath, checksumFile, createBackupManifest, verifyBackupManifest } from '../src/backup-checksum.js';
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'yas-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.bak');
  writeFileSync(file, 'abc');
  return file;
}
test('known SHA-256 digest', t => {
  assert.deepEqual(checksumFile(fixture(t)), { sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', bytes: 3 });
});
test('create and verify, no local path in manifest', t => {
  const f = fixture(t); const created = createBackupManifest(f);
  assert.equal(verifyBackupManifest(f).sha256, created.sha256);
  assert.equal(readFileSync(backupManifestPath(f), 'utf8').includes(f), false);
  if (process.platform !== 'win32') assert.equal(statSync(backupManifestPath(f)).mode & 0o077, 0);
});
test('tampered backup fails verification', t => {
  const f = fixture(t); createBackupManifest(f); writeFileSync(f, 'abd');
  assert.throws(() => verifyBackupManifest(f), /mismatch/);
});
test('manifest required by default', t => {
  const f = fixture(t); assert.throws(() => verifyBackupManifest(f));
  assert.equal(verifyBackupManifest(f, {required: false}).manifest, 'missing');
});
test('manifest cannot be overwritten', t => {
  const f = fixture(t); createBackupManifest(f);
  const before = readFileSync(backupManifestPath(f));
  assert.throws(() => createBackupManifest(f), /EEXIST/);
  assert.deepEqual(readFileSync(backupManifestPath(f)), before);
});
test('malformed, wrong-type and oversized manifests rejected', t => {
  const f = fixture(t); const m = backupManifestPath(f);
  for (const data of ['{broken', '{"format":"yas-sqlite-backup-sha256-v1","sha256":123,"bytes":3}', 'x'.repeat(4097)]) {
    writeFileSync(m, data); assert.throws(() => verifyBackupManifest(f));
  }
});
test('multi-chunk and empty backups', t => {
  const f = fixture(t);
  writeFileSync(f, Buffer.alloc(2 * 1024 * 1024 + 17, 7));
  assert.equal(createBackupManifest(f).bytes, 2097169);
  assert.equal(verifyBackupManifest(f).bytes, 2097169);
  rmSync(backupManifestPath(f)); writeFileSync(f, '');
  assert.equal(createBackupManifest(f).bytes, 0);
  assert.equal(verifyBackupManifest(f).bytes, 0);
});
test('symbolic link manifest rejected on Linux', {skip: process.platform !== 'linux'}, t => {
  const f = fixture(t); symlinkSync(f, backupManifestPath(f));
  assert.throws(() => verifyBackupManifest(f));
});
test('CLI returns nonzero for invalid backup', t => {
  const f = fixture(t);
  assert.equal(spawnSync(process.execPath, ['src/cli.js','create',f]).status, 0);
  assert.equal(spawnSync(process.execPath, ['src/cli.js','verify',f]).status, 0);
  writeFileSync(f, 'broken');
  assert.equal(spawnSync(process.execPath, ['src/cli.js','verify',f]).status, 1);
});
