# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub's private vulnerability reporting](https://github.com/yuhuanowo/Nook/security/advisories/new), not in a public issue. Include the affected route or file, the steps to reproduce, and what an attacker gains.

## Supported versions

Fixes go into `main` and the latest release. Older releases are not patched.

## Scope

In scope: this repository, including `vendor/yunui` as it is used here. Out of scope: vulnerabilities in third-party services Nook connects to, and deployments that run with development settings (`NODE_ENV` other than `production`, `NOOK_CALDAV_ALLOW_PRIVATE`).
