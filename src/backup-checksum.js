import { createHash } from 'node:crypto';
import { closeSync, openSync, fstatSync, readSync, writeSync, fsyncSync, constants, unlinkSync } from 'node:fs';

const FORMAT = 'yas-sqlite-backup-sha256-v1';
const CHUNK_BYTES = 1024 * 1024;
const MAX_MANIFEST_BYTES = 4096;

export function backupManifestPath(file) {
  return `${file}.sha256.json`;
}

// Intended for a stable, completed backup in a directory controlled by the caller.
function openRegular(file) {
  if (typeof file !== 'string' || !file) throw new TypeError('Expected a non-empty path string');
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    if (!fstatSync(fd).isFile()) throw new Error('Expected a regular file');
    return fd;
  } catch (error) { closeSync(fd); throw error; }
}

function checkStable(fd, before, bytes) {
  const after = fstatSync(fd, { bigint: true });
  if (before.size !== after.size || before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs || BigInt(bytes) !== after.size) {
    throw Object.assign(new Error('File changed while being read'), { code: 'ECHANGED' });
  }
}

export function checksumFile(file) {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(CHUNK_BYTES);
  const fd = openRegular(file);
  let bytes = 0;
  try {
    const before = fstatSync(fd, { bigint: true });
    for (;;) {
      const n = readSync(fd, buffer, 0, buffer.length, null);
      if (!n) break;
      hash.update(buffer.subarray(0, n));
      bytes += n;
    }
    checkStable(fd, before, bytes);
  } finally { closeSync(fd); }
  return { sha256: hash.digest('hex'), bytes };
}

export function createBackupManifest(file) {
  const target = backupManifestPath(file);
  const manifest = { format: FORMAT, createdAt: new Date().toISOString(), ...checksumFile(file) };
  const data = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  const fd = openSync(target, 'wx', 0o600);
  try {
    try {
      let written = 0;
      while (written < data.length) {
        const n = writeSync(fd, data, written, data.length - written, null);
        if (n === 0) throw Object.assign(new Error('Manifest write stalled'), { code: 'EIO' });
        written += n;
      }
      fsyncSync(fd);
    } finally { closeSync(fd); }
  } catch (error) {
    try { unlinkSync(target); } catch { /* preserve original error */ }
    throw error;
  }
  return { manifest: 'created', sha256: manifest.sha256, bytes: manifest.bytes };
}

export function verifyBackupManifest(file, { required = true } = {}) {
  if (typeof file !== 'string' || !file) throw new TypeError('Expected a non-empty path string');
  let fd;
  try { fd = openRegular(backupManifestPath(file)); }
  catch (error) {
    if (error.code !== 'ENOENT' || required) throw error;
    return { manifest: 'missing', sha256: null, bytes: null };
  }
  let manifest;
  try {
    const before = fstatSync(fd, { bigint: true });
    const buffer = Buffer.alloc(MAX_MANIFEST_BYTES + 1);
    let total = 0;
    while (total < buffer.length) {
      const n = readSync(fd, buffer, total, buffer.length - total, null);
      if (!n) break;
      total += n;
    }
    if (total > MAX_MANIFEST_BYTES) throw new Error('Manifest exceeds size limit');
    checkStable(fd, before, total);
    try {
      manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, total)));
    } catch { throw new Error('Invalid manifest encoding or JSON'); }
  } finally { closeSync(fd); }
  if (manifest?.format !== FORMAT || typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)
      || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 0) throw new Error('Invalid manifest');
  const actual = checksumFile(file);
  if (actual.sha256 !== manifest.sha256 || actual.bytes !== manifest.bytes) {
    throw Object.assign(new Error('Backup checksum mismatch'), { code: 'EMISMATCH' });
  }
  return { manifest: 'verified', ...actual };
}
