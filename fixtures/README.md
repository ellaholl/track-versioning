# Fixtures

Each `.als` here is `base.als` with exactly one known change, listed in `scripts/fixture-list.ts`.
Make them with Live's built-in devices only: no samples, recordings or third-party plugins.

Run `npm run fixtures:check` before committing any. It reports missing or unreadable files and
flags folder paths, drive names and email addresses.
