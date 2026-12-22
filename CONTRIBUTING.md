# Contributing

Bug reports, fixes and features are welcome. For anything larger than a fix, open an issue first so the approach can be agreed before you build it.

## Setup

```sh
pnpm install
cp .env.example .env.local   # optional: accounts, sync and the companion stay off without it
pnpm dev
```

The architecture, the conventions and the pitfalls are in [docs/](docs/README.md). Read [docs/DEVELOPING.md](docs/DEVELOPING.md) before your first change.

## Pull requests

1. Branch from `main`. One topic per pull request.
2. Run `pnpm check` (types, lint, formatting, the YunUI audit and unit tests). Changes to what's on screen also need a Playwright test.
3. Interface text goes into both `messages/zh-TW.json` and `messages/en.json`.
4. Attach before and after screenshots for visual changes, on a desktop and a 390 px wide phone.
5. Describe what changed and why. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).

## Licence

Nook is licensed under [AGPL-3.0-or-later](LICENSE). By contributing you agree that your contribution is licensed under the same terms. Only add artwork, audio or code whose licence allows redistribution, and record it in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
