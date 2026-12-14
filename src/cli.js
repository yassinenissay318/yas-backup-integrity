#!/usr/bin/env node
import { createBackupManifest, verifyBackupManifest } from './backup-checksum.js';
const [command, file, ...rest] = process.argv.slice(2);
if (!file || rest.length || !['create', 'verify'].includes(command)) {
  console.error('Usage: yas-backup-integrity <create|verify> <backup-file>');
  process.exitCode = 2;
} else {
  try {
    const result = command === 'create' ? createBackupManifest(file) : verifyBackupManifest(file);
    console.log(JSON.stringify(result));
  } catch (error) {
    // Filesystem errors can include a private path. Parser errors may quote input.
    const messages = new Map([
      ['EEXIST', 'Manifest already exists.'],
      ['ENOENT', 'Backup or manifest not found.'],
      ['EACCES', 'Permission denied.'],
      ['ECHANGED', 'File changed during the check.'],
      ['EMISMATCH', 'Backup checksum mismatch.'],
      ['EIO', 'File input/output error.'],
    ]);
    console.error(messages.get(error.code) ?? 'Integrity check failed. Check the files and manifest format.');
    process.exitCode = 1;
  }
}
