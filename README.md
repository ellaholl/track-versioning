# Track Versioning

Version history for Ableton Live Sets: save snapshots of a song, see what changed in plain language, and restore an earlier version as a copy.

**Status: early development.** So far it can only open a Live Set and read its contents. Snapshots, diffs and restore are not built yet.

It only ever reads your `.als` files. It never edits or overwrites them.

## Development

Needs Node 24 or later.

```sh
npm install
npm test
npm run typecheck
npm run lint
npm run build
```
