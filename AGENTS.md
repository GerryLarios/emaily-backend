# emaily-mcp

MCP server (stdio) that lets an AI send email over SMTP: preview first, then send.

## Commands

Develop on Node 26 (`.nvmrc`); the package supports Node 24 and newer.

```sh
npm ci
npm run typecheck
npm test          # node:test, runs the .ts files directly, no network
npm run build     # compiles src/ to dist/
```

## Layout

| File | Holds |
|---|---|
| `src/index.ts` | Entry point: config, transport, stdio |
| `src/server.ts` | The MCP tools and the send confirmation |
| `src/drafts.ts` | In-memory previews: expiry, single use, envelope match |
| `src/mail.ts` | SMTP transport, attachments, message rendering |
| `src/config.ts` | Environment variables |
| `test/` | `server.test.ts` drives the server over stdio against a fake SMTP server |

## Code rules

- Imports between source files use the `.ts` extension; the build rewrites it.
- Only erasable TypeScript syntax (no enums, parameter properties or namespaces).
- stdout carries the MCP protocol. Log with `console.error`.
- Use `@modelcontextprotocol/server` 2.x, not the v1 `@modelcontextprotocol/sdk`.

## Safety rules

Keep these true; change one only if the owner asks.

- Nothing is sent without a preview. A draft is sent once and expires after 30 minutes.
- `send_email` must match the previewed to, cc, bcc and subject.
- Clients with form elicitation get a confirmation before sending.
- Attachments come only from `ATTACHMENTS_DIR`, with symlinks resolved first.
- At most 10 recipients per message. No bulk sending.
- The SMTP password never appears in tool results or logs.
- Never send real email from tests, and never commit credentials or personal files (`data/`, `.env*`).

## Releases

Pushing a `v*` tag that matches the version in `package.json` creates a GitHub release with the packed tarball. Publishing to npm is not set up; `package.json` is `private`.
