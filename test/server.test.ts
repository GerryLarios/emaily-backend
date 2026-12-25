import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:net';
import { after, before, test } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

// A minimal local SMTP server that records what it receives.
const received: string[] = [];
let smtp: Server;

before(async () => {
  smtp = createServer((socket) => {
    let buffer = '';
    let inData = false;
    socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf(inData ? '\r\n.\r\n' : '\r\n')) !== -1) {
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + (inData ? 5 : 2));
        if (inData) {
          received.push(part);
          inData = false;
          socket.write('250 ok\r\n');
        } else if (part === 'DATA') {
          inData = true;
          socket.write('354 go\r\n');
        } else {
          socket.write(part === 'QUIT' ? '221 bye\r\n' : '250 ok\r\n');
        }
      }
    });
  });
  await new Promise<void>((done) => smtp.listen(0, '127.0.0.1', done));
});
after(() => smtp.close());

type Answer = 'yes' | 'no' | 'decline' | 'unsupported';

async function connect(answer: Answer, mode: 'legacy' | 'auto', env: Record<string, string> = {}) {
  const client = new Client(
    { name: 'test', version: '0' },
    { capabilities: answer === 'unsupported' ? {} : { elicitation: { form: {} } }, versionNegotiation: { mode } },
  );
  const asked: string[] = [];
  if (answer !== 'unsupported') {
    client.setRequestHandler('elicitation/create', async (request) => {
      asked.push(request.params.message);
      return answer === 'decline' ? { action: 'decline' } : { action: 'accept', content: { send: answer === 'yes' } };
    });
  }
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
      env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: String((smtp.address() as { port: number }).port), MAIL_FROM: 'me@example.com', ...env },
    }),
  );
  return { client, asked };
}

const text = (result: unknown) => (result as { content: { text: string }[] }).content[0].text;
const message = { to: ['a@example.com'], subject: 'Hi' };

for (const mode of ['legacy', 'auto'] as const) {
  for (const answer of ['yes', 'no', 'decline', 'unsupported'] as const) {
    test(`${mode} client, confirmation: ${answer}`, async () => {
      const { client, asked } = await connect(answer, mode);
      try {
        assert.equal(client.getNegotiatedProtocolVersion()?.startsWith('2026'), mode === 'auto');
        const preview = await client.callTool({ name: 'preview_email', arguments: { ...message, body: 'Hello' } });
        const draft_id = /draft_id: (\S+)/.exec(text(preview))![1];
        const count = received.length;
        const sent = await client.callTool({ name: 'send_email', arguments: { draft_id, ...message } });
        const delivered = answer === 'yes' || answer === 'unsupported';

        assert.equal(received.length - count, delivered ? 1 : 0, text(sent));
        assert.match(text(sent), delivered ? /^Sent/ : /Nothing was sent/);
        assert.equal(asked.length, answer === 'unsupported' ? 0 : 1);
        if (asked.length) assert.match(asked[0], /a@example\.com[\s\S]*Hello/);
      } finally {
        await client.close();
      }
    });
  }
}

test('a listed file can be attached and sent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'emaily-'));
  await writeFile(join(dir, 'screenshot.png'), 'image');
  const { client } = await connect('yes', 'auto', { ATTACHMENTS_DIR: dir });
  try {
    const listed = await client.callTool({ name: 'list_attachments', arguments: {} });
    const path = text(listed).split(' (')[0];
    const preview = await client.callTool({ name: 'preview_email', arguments: { ...message, body: 'See', attachments: [path] } });
    const draft_id = /draft_id: (\S+)/.exec(text(preview))![1];
    await client.callTool({ name: 'send_email', arguments: { draft_id, ...message } });
    assert.match(received.at(-1)!, /filename=screenshot\.png/);
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
});
