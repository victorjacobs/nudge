# MSN archive viewer

## Safety

- The archive configured through `MSN_LOG_DIR` is treasured and irreplaceable. Treat it as strictly read-only.
- Never rename, move, rewrite, delete, normalize, or generate files inside the configured archive directory.
- Do not copy chat contents into this repository, commits, deployments, fixtures, screenshots, or external services.
- `demo-archive` is deterministic, wholly fictional screenshot data. It must never incorporate text, names, aliases, or addresses from the real archive.
- The app is intentionally local-only. It reads logs on demand through server-side route handlers.

## Development

- Use the Nix flake through direnv for all project tooling. Private archive settings belong in ignored `.envrc.local`.
- Run `direnv allow`, then `npm run dev`.
- Run `npm run dev:demo` for screenshot-safe data; regenerate it with `npm run demo:generate`.
- Verify with `npm run lint` and `npm run build` inside the Nix environment.
- Do not publish or deploy this app: a hosted runtime cannot access the local archive, and the contents are private.

## Log formats

- Early logs are UTF-8/BOM `.AdiumHTMLLog` files containing loose `div.send`, `div.receive`, and `div.status` markup.
- Early message rows contain only email addresses. Recover the contact's display name from nearby sign-in, sign-out, away, and return status rows; an identifying status may occur after the messages.
- Later logs are XML, either a `.chatlog` file or a `.chatlog` bundle directory containing an `.xml` file.
- Parsers live in `lib/archive.ts`. Paths received from the browser must stay confined beneath `MSN_LOG_DIR`.
- Discovery indexing lives in `lib/discovery.ts` and writes only to ignored `.nudge/`, never to the archive.
- Main archive APIs prefer the completed SQLite read model and fall back to raw parsing during the first index build.

## Product direction

- Recreate the Windows Live Messenger 8 era with CSS and native UI, while keeping browsing and reading practical.
- Primary flow: choose a contact, choose a dated session, read/filter its messages.
- Discovery flow: build an incremental local index, search all messages, resurface random/seasonal sessions, browse the timeline, and inspect notable-session heuristics.
