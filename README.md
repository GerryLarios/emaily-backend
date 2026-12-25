# emaily-mcp

[![CI](https://github.com/GerryLarios/emaily-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/GerryLarios/emaily-backend/actions/workflows/ci.yml)

An MCP server that lets an AI send email from your own account over SMTP. You see each message before it goes out.

```
You -> AI -> list_attachments -> preview_email -> you approve -> send_email -> your mail server
```

| Tool | Does |
|---|---|
| `list_attachments` | Lists the files that can be attached, newest first. Names only. |
| `preview_email` | Shows exactly what would be sent. Sends nothing. |
| `send_email` | Sends a previewed message, once, within 30 minutes. |

Plain text bodies, optional attachments, at most 10 recipients per message.

## Setup

Needs Node.js 24 or newer. It is not on npm yet, so build it from source:

```sh
git clone https://github.com/GerryLarios/emaily-backend.git
cd emaily-backend
npm install
npm run build
```

### Settings

| Variable | Meaning |
|---|---|
| `SMTP_HOST` | Required, for example `smtp.gmail.com` |
| `SMTP_PORT` | Default `587`. `465` uses TLS from the start |
| `SMTP_USER`, `SMTP_PASS` | Your mail login |
| `MAIL_FROM` | Sender address. Defaults to `SMTP_USER` |
| `ATTACHMENTS_DIR` | The only folder files can be attached from. Unset means no attachments |

**Gmail:** turn on 2-step verification, then create an [app password](https://myaccount.google.com/apppasswords) and use it as `SMTP_PASS`. Work and school accounts may not allow this.

### Attachments

Put the files you may want to send in `ATTACHMENTS_DIR`. Subfolders work:

```
cv/cv-english-backend.pdf
letters/cover-letter.pdf
screenshots/
```

The AI picks by file name, so name files clearly. Then ask, for example, "send Ana my latest screenshot". An image pasted into the chat cannot be attached; save it to the folder first. On a Mac, Cmd+Shift+5 and then Options lets you choose where screenshots are saved. Hidden files and symlinks are not listed.

### Claude Code

```sh
claude mcp add emaily \
  -e SMTP_HOST=smtp.gmail.com \
  -e SMTP_USER=you@gmail.com \
  -e SMTP_PASS=your-app-password \
  -e ATTACHMENTS_DIR=/absolute/path/to/folder \
  -- node /absolute/path/to/emaily-backend/dist/index.js
```

This command stays in your shell history, password included. To avoid that, add the server with a placeholder and edit the config file afterwards.

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "emaily": {
      "command": "node",
      "args": ["/absolute/path/to/emaily-backend/dist/index.js"],
      "env": {
        "SMTP_HOST": "smtp.gmail.com",
        "SMTP_USER": "you@gmail.com",
        "SMTP_PASS": "your-app-password",
        "ATTACHMENTS_DIR": "/absolute/path/to/folder"
      }
    }
  }
}
```

## Security

- **Do not set `send_email` to "always allow".** If your AI app supports confirmation forms (MCP elicitation), the server asks you before sending. If it does not, the app's tool permission prompt is your only approval.
- An email the AI reads can contain instructions meant to make it send things. Check recipients, including Cc and Bcc, and attachments before approving.
- Put only files you would be willing to send in `ATTACHMENTS_DIR`.
- Your password is stored in plain text in your AI app's config. Use an app password you can revoke.

## Development

Node.js 26 (`nvm install`).

```sh
npm test
npm run typecheck
npm run build
```

CI runs the type check, tests and a packaging check on Node 24 and 26, for every pull request and branch push.

To release, set the version and push its tag. This creates a GitHub release with the packed tarball; it does not publish to npm.

```sh
npm version patch   # commits and tags
git push --follow-tags
```

Coding agents: see [AGENTS.md](AGENTS.md).

The original Emaily web app is at the `legacy-emaily` git tag.
