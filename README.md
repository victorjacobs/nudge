# Nudge

Nudge is a private, local viewer for old Adium MSN Messenger chat logs. It recreates the Windows Live Messenger 8 era while making a large archive practical to browse.

It treats the original logs as an immutable source and builds a disposable local SQLite read model beside the app. There is no upload, analytics, or write path back into the archive.

## Features

- Windows Live Messenger 8-inspired interface
- Contact list ordered by conversation count
- Cross-session display-name recovery from message and presence history
- Conversation browsing by contact, year, and date
- Search within the open conversation
- Full-archive search with contact and year filters
- “Surprise me” and seasonal conversation resurfacing
- Activity timeline across the archive
- Notable-session rankings for long chats, late nights, rapid exchanges, shared links, and reunions
- Support for early `.AdiumHTMLLog` files
- Support for XML `.chatlog` files and bundle directories
- Recovery of legacy display names from sign-in, sign-out, and away events
- Responsive layout for smaller screens
- Strict path confinement and read-only archive access
- Fictional demo archive for screenshots and development

## Screenshot

The screenshot uses the fictional archive in `demo-archive`; it contains no real chat history or identities.

[![Nudge displaying the fictional demo archive](docs/nudge-demo.png)](docs/nudge-demo.png)

## Requirements

- [Nix](https://nixos.org/download/)
- [direnv](https://direnv.net/)

Everything else, including Node.js, comes from the project flake.

## Try the demo

```sh
direnv allow
npm ci
npm run dev:demo
```

Open [http://localhost:3001](http://localhost:3001).

The demo contains six invented contacts and 15 fictional conversations spanning 2005–2009. It exercises both supported Adium formats. Regenerate it deterministically with:

```sh
npm run demo:generate
```

## Use your own archive

Create a private local configuration:

```sh
cp .envrc.example .envrc.local
```

Edit `.envrc.local`:

```sh
export MSN_LOG_DIR="/path/to/your/MSN.account@example.com"
export MSN_ACCOUNT="account@example.com"
export MSN_PROFILE_NAME="Your name"
```

Then reload the environment and start Nudge:

```sh
direnv allow
npm run dev
```

`MSN_LOG_DIR` should point at the directory containing one subdirectory per contact. Nudge never modifies that directory.

Nudge starts indexing automatically when the main archive opens. Until the first index is ready, the main view reads the source logs directly; subsequent contact, session, and message reads come from SQLite. Open **Discover** to monitor or manually refresh the index.

The incremental index is stored under ignored, owner-only `.nudge/`, separately for each configured archive. It contains a searchable local copy of parsed messages, so treat that directory as private. Deleting it is safe and causes Nudge to rebuild it; refreshing only reads source logs whose size or modification time changed.

## Supported archive layouts

Nudge recognizes:

```text
MSN.account@example.com/
├── friend@example.com/
│   ├── friend@example.com (2005-11-23).AdiumHTMLLog
│   ├── friend@example.com (2008-05-02T12.05.31+0200).chatlog
│   └── friend@example.com (2009-02-01T22.47.44+0100).chatlog/
│       └── friend@example.com (2009-02-01T22.47.44+0100).xml
```

Early HTML logs often record only an email address on message rows. Nudge recovers the display name from nearby presence events where possible.

## Development

```sh
npm run lint
npm run build
```

Project tooling must run inside the Nix/direnv environment. See `AGENTS.md` for the archive-safety constraints and implementation notes.

## Privacy and deployment

Nudge is intended to run locally. A hosted instance cannot access a local archive unless chat contents are copied or uploaded, which this project deliberately does not do.

The committed `demo-archive` is entirely synthetic. Keep real archive paths and account details in `.envrc.local`, which Git ignores.
