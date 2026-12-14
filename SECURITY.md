# Security policy

## Reporting a problem

Use **Security → Report a vulnerability** on GitHub if available. If this option is unavailable, open an issue asking only for a private reporting channel. Wait for a maintainer response before sharing details.

Include the version or commit, operating system, Node.js version, observed result and a minimal synthetic example. Keep real backups, manifests, paths, credentials, personal data and private logs out of public issues and pull requests.

## Scope

Reports about incorrect verification, unexpected file changes or unintended disclosure are welcome for the current 0.1.x line. Use a private, stable directory and an independently trusted manifest. A bare SHA-256 digest cannot authenticate the writer. Perform a separate restore drill to check recoverability.

The CLI prints a file digest and size on success. Restrict access to logs containing these values. See the [technical guide](docs/technical-guide.md) for filesystem assumptions and limits.
