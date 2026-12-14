# Contributing

Start with Node.js 22 or newer. Run `node --test` from the repository root. No package installation, database, network service or credentials are required.

1. Describe the behavior you expected and the result you observed.
2. Add a regression test with synthetic data in a temporary directory. Remove the fixture after the test.
3. Keep the change focused. Explain any impact on the manifest format, error behavior or supported platforms.
4. Run `npm test` and include your Node.js version, operating system and test result in the pull request.

Use the [security policy](SECURITY.md) for sensitive reports. Do not submit production data, private configuration, credentials or copied code without compatible rights and attribution. By contributing, you confirm that you may license your contribution under the [MIT License](LICENSE).
