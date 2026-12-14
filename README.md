# YAS Backup Integrity

Check that a completed backup still contains the bytes you saved. This small Node.js library and command-line tool writes a SHA-256 digest and byte count to a JSON file beside the backup. It runs offline and has no package dependencies.

Use it after copying an archive to another disk, before a restore drill, or in a scheduled job that must stop if a backup has changed. It works on any regular file, including a completed SQLite snapshot.

**Trust the manifest first.** Someone who can replace both files can generate a matching pair. Store a protected copy of the manifest separately. A successful check alone cannot tell you whether the data can be restored.

## Run a first check

You need Node.js 22 or newer. These examples use a POSIX shell and a new working directory. No dependency installation or registry access is needed after checkout.

```sh
git clone https://github.com/yassinenissay318/yas-backup-integrity.git
cd yas-backup-integrity
node --test
node -e "require('node:fs').writeFileSync('example.bak', 'abc', {flag: 'wx'})"
node src/cli.js create example.bak
node src/cli.js verify example.bak
```

The first command on the backup creates `example.bak.sha256.json`. Verification prints one JSON record.

```json
{"manifest":"verified","sha256":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad","bytes":3}
```

Try a failed check on the example you just created.

```sh
node -e "require('node:fs').appendFileSync('example.bak', '!')"
node src/cli.js verify example.bak
```

Expect `Backup checksum mismatch.` on standard error and exit status `1`. Keep the original manifest and investigate the difference. Recreating the manifest from suspect bytes would discard the evidence you need.

| Exit status | Meaning |
| --- | --- |
| 0 | Manifest created or verification passed |
| 1 | Missing, unreadable, invalid or changed data, or creation failed |
| 2 | Invalid command or argument count |

To install the CLI in a local Node project, run `npm pack --ignore-scripts` in this checkout and install the generated tarball from the consuming project using `npm install --offline --ignore-scripts /path/to/yas-backup-integrity-0.1.0.tgz`. The executable is `node_modules/.bin/yas-backup-integrity`. The source checkout works without npm.

## Use the library

After installing the tarball, run this code in an ES module in the consuming project. Supply the path of a finished backup with no existing manifest.

```js
import { createBackupManifest, verifyBackupManifest } from 'yas-backup-integrity';

const file = process.argv[2];
createBackupManifest(file); // Run once, at the trusted source.
const result = verifyBackupManifest(file); // Repeat after transfer.
console.log(result.manifest, result.bytes);
```

See the [technical guide](docs/technical-guide.md) for a transfer example, API details, format and failure handling. The API is synchronous. Use a separate process or worker for large files in a server application.

## Origin and maintenance

The project grew out of a SQLite backup workflow where an interrupted transfer could go unnoticed until restore time. This standalone edition keeps the checksum format and removes the database and deployment dependencies. It requires a manifest by default and refuses to overwrite an existing one.

This is an initial release. The maintenance priorities are preserving compatibility with existing manifests, testing filesystem failures and keeping the tool usable offline. Reports with small, synthetic examples are particularly helpful. See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md).

Released under the [MIT License](LICENSE).
