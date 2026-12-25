import { CLIENT_CAPABILITIES_META_KEY, McpServer, inputRequired, inputResponse, type ClientCapabilities, type ServerContext } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { Config } from './config.ts';
import type { Drafts } from './drafts.ts';
import { listAttachments, loadAttachments, render, send, type Email, type Transport } from './mail.ts';

const MAX_RECIPIENTS = 10;
const MAX_LISTED = 200;

const addresses = z.array(z.email()).max(MAX_RECIPIENTS);
const subject = z.string().min(1).max(500).regex(/^[^\r\n]*$/, 'Subject must be one line');
const messageId = z.string().regex(/^<[^<>\s]+>$/, 'Expected a Message-ID like <abc@example.com>');

const reply = (text: string, isError = false) => ({ content: [{ type: 'text' as const, text }], isError });

export function createServer(config: Config, drafts: Drafts, transport: Transport, version: string) {
  const server = new McpServer({ name: 'emaily-mcp', version });

  /** Whether the client can show the user a confirmation form. */
  function canAsk(ctx: ServerContext): boolean {
    // 2026 clients declare capabilities on each request; older ones once, when connecting.
    const envelope = ctx.mcpReq.envelope as Record<string, unknown> | undefined;
    const capabilities =
      (envelope?.[CLIENT_CAPABILITIES_META_KEY] as ClientCapabilities | undefined) ?? server.server.getClientCapabilities();
    const elicitation = capabilities?.elicitation;
    // An empty object means form support; { url: {} } alone does not.
    return Boolean(elicitation && (elicitation.form || !elicitation.url));
  }

  server.registerTool(
    'list_attachments',
    {
      title: 'List attachments',
      description:
        'List the files that can be attached to an email, newest first. ' +
        'Use it to find the right file before calling preview_email. Returns names, not contents.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const files = await listAttachments(config.attachmentsDir);
      if (!files.length) return reply('The attachments folder is empty.');
      const lines = files
        .slice(0, MAX_LISTED)
        .map((file) => `${file.path} (${file.size} bytes, modified ${file.modified.toISOString()})`);
      if (files.length > MAX_LISTED) lines.push(`${files.length - MAX_LISTED} older files not shown.`);
      return reply(lines.join('\n'));
    },
  );

  server.registerTool(
    'preview_email',
    {
      title: 'Preview email',
      description:
        'Prepare a plain text email and show exactly what would be sent. Sends nothing. ' +
        'Show the preview to the user, then call send_email with the returned draft_id.',
      inputSchema: z.object({
        to: addresses.min(1),
        cc: addresses.default([]),
        bcc: addresses.default([]),
        subject,
        body: z.string().min(1).max(100_000),
        attachments: z.array(z.string()).max(10).default([]).describe('File paths inside the attachments folder, as returned by list_attachments'),
        in_reply_to: messageId.optional().describe('Message-ID of the email being answered'),
        references: z.array(messageId).max(50).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      if (args.to.length + args.cc.length + args.bcc.length > MAX_RECIPIENTS) {
        return reply(`At most ${MAX_RECIPIENTS} recipients per message`, true);
      }
      const email: Email = {
        from: config.from,
        to: args.to,
        cc: args.cc,
        bcc: args.bcc,
        subject: args.subject,
        text: args.body,
        inReplyTo: args.in_reply_to,
        references: args.references ?? (args.in_reply_to ? [args.in_reply_to] : undefined),
        attachments: await loadAttachments(args.attachments, config.attachmentsDir),
      };
      return reply(`draft_id: ${drafts.add(email)}\nNot sent yet. Expires in 30 minutes.\n\n${render(email)}`);
    },
  );

  server.registerTool(
    'send_email',
    {
      title: 'Send email',
      description:
        'Send a previewed email. It cannot be recalled. Only call this after the user has seen the preview. ' +
        'to, cc, bcc and subject must equal the previewed values.',
      inputSchema: z.object({
        draft_id: z.string(),
        to: addresses.min(1),
        cc: addresses.default([]),
        bcc: addresses.default([]),
        subject,
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    async (args, ctx) => {
      if (canAsk(ctx)) {
        const email = drafts.check(args.draft_id, args);
        const answer = inputResponse(ctx.mcpReq.inputResponses, 'confirm');
        if (answer.kind === 'missing') {
          return inputRequired({
            inputRequests: {
              confirm: inputRequired.elicit({
                message: `Send this email?\n\n${render(email)}`,
                requestedSchema: {
                  type: 'object',
                  properties: { send: { type: 'boolean', title: 'Send it' } },
                  required: ['send'],
                },
              }),
            },
          });
        }
        if (answer.kind !== 'elicit' || answer.action !== 'accept' || answer.content?.send !== true) {
          return reply('The user did not confirm. Nothing was sent.', true);
        }
      }

      // Used up before sending: after a failure the mail may or may not have left.
      const email = drafts.take(args.draft_id, args);
      try {
        const info = await send(transport, email);
        const rejected = info.rejected?.length ? `\nRejected by the server: ${info.rejected.join(', ')}` : '';
        return reply(`Sent. Message-ID: ${info.messageId}${rejected}`);
      } catch (error) {
        let message = error instanceof Error ? error.message : String(error);
        if (config.auth) message = message.replaceAll(config.auth.pass, '***');
        return reply(`Sending failed: ${message}\nCheck your Sent folder before trying again with a new preview.`, true);
      }
    },
  );

  return server;
}
