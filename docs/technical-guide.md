# Technical guide

## Check a transfer

Use a finished snapshot in a private directory. For SQLite, make a consistent snapshot with a database-aware backup method before hashing it. Copying an active database file alone can miss data that is still in its write-ahead log.

This example models an accidental copy error. Run it from the checkout in a fresh shell. It creates two private temporary directories and prints their locations for inspection.

```sh
set -eu
source_dir=$(mktemp -d)
target_dir=$(mktemp -d)
printf '%s\n' "$source_dir" "$target_dir"
printf 'sample snapshot\n' > "$source_dir/archive.bak"
node src/cli.js create "$source_dir/archive.bak"
cp "$source_dir/archive.bak" "$target_dir/archive.bak"
cp "$source_dir/archive.bak.sha256.json" "$target_dir/archive.bak.sha256.json"
node src/cli.js verify "$target_dir/archive.bak"
```

For an untrusted transfer, obtain the expected manifest from a separately protected source and put it beside the received file in a directory you control. If verification fails, quarantine the copy and investigate. Check the original against its protected manifest before trying again. Test recovery independently.

## Data flow

1. Open a regular file for reading. Use `O_NOFOLLOW` and `O_NONBLOCK` when the platform exposes them. Inspect the open descriptor.
2. Feed up to 1 MiB per read into the Node.js SHA-256 implementation. Compare size, modification time and change time before and after the read. Check the number of bytes processed.
3. For creation, open the sidecar exclusively with requested mode `0600`. Retry short writes, fail on zero progress, sync and close the descriptor. On failure after opening, try to remove the incomplete file. A previous manifest is never deliberately replaced.
4. For verification, read the sidecar first with a 4,096-byte limit and one extra byte to detect overflow. Validate its encoding, JSON and fields. Hash the backup and require both size and digest to match.

The command-line wrapper translates errors into short messages. Direct library callers should sanitize filesystem errors before logging them. They may include file paths.

## Format

```json
{
  "format": "yas-sqlite-backup-sha256-v1",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "sha256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  "bytes": 3
}
```

This example describes the three bytes `abc`. The SQLite identifier preserves compatibility with earlier manifests for the same byte-level check. No database parser runs.

| Field | Verifier behavior |
| --- | --- |
| `format` | Must equal the identifier shown above |
| `sha256` | Exactly 64 lowercase hexadecimal characters |
| `bytes` | Nonnegative safe integer equal to the number of bytes read |
| `createdAt` | Written as a UTC timestamp. Informational and ignored during verification |

The reader ignores unknown fields. Generated manifests contain no source path. Sizes, timestamps and file fingerprints can still be sensitive.

## Synchronous API

All file arguments are non-empty path strings. Import from `./src/backup-checksum.js` in a checkout or `yas-backup-integrity` in an installed project.

| Function | Successful result |
| --- | --- |
| `backupManifestPath(file)` | Appends `.sha256.json` to the supplied path |
| `checksumFile(file)` | `{ sha256, bytes }` |
| `createBackupManifest(file)` | `{ manifest: 'created', sha256, bytes }` |
| `verifyBackupManifest(file)` | `{ manifest: 'verified', sha256, bytes }` |
| `verifyBackupManifest(file, { required: false })` | If missing, `{ manifest: 'missing', sha256: null, bytes: null }`. Otherwise verifies normally |

Only `verified` is a successful verification. Optional mode skips hashing when opening the manifest returns `ENOENT`. It cannot establish that the backup exists. Errors throw. Distinguish `EEXIST` (existing sidecar), `ECHANGED` (changed during reading) and `EMISMATCH` (content differs) when appropriate.

## Boundaries

Work in a trusted, stable directory on a local filesystem. Concurrent writers, hostile parent directories, timestamp granularity and path replacements can defeat metadata checks. Platform support for link flags and file permissions varies. Do not rely on exclusive creation on network filesystems. Verification covers bytes read at check time only.

The manifest can be visible while being written. Wait for successful completion of the creator before verifying. The directory itself is not synced. Power loss may leave a missing or partial manifest. For suspect files, recover a known-good manifest before proceeding.

See [Node.js file system documentation](https://nodejs.org/api/fs.html) for platform behavior and [SQLite's backup API](https://sqlite.org/backup.html) for database consistency.
