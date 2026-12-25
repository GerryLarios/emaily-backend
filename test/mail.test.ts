import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import nodemailer from 'nodemailer';
import { loadConfig } from '../src/config.ts';
import { listAttachments, loadAttachments, send, type Transport } from '../src/mail.ts';

let base: string;
let dir: string;

before(async () => {
  base = await mkdtemp(join(tmpdir(), 'emaily-'));
  dir = join(base, 'allowed');
  await mkdir(dir);
  await writeFile(join(dir, 'cv.pdf'), 'cv');
  await writeFile(join(base, 'secret.txt'), 'secret');
  await symlink(join(base, 'secret.txt'), join(dir, 'link.txt'));
});
after(() => rm(base, { recursive: true, force: true }));

test('reads a file inside the folder', async () => {
  const [file] = await loadAttachments(['cv.pdf'], dir);
  assert.equal(file.filename, 'cv.pdf');
  assert.equal(file.content.toString(), 'cv');
});

test('refuses files outside the folder', async () => {
  for (const path of ['../secret.txt', join(base, 'secret.txt'), 'link.txt']) {
    await assert.rejects(loadAttachments([path], dir), /outside/, path);
  }
});

test('lists files newest first, without hidden files or symlinks', async () => {
  const folder = join(base, 'listed');
  await mkdir(join(folder, 'letters'), { recursive: true });
  await mkdir(join(folder, '.private'));
  await writeFile(join(folder, 'old.pdf'), 'old');
  await writeFile(join(folder, 'letters', 'new.txt'), 'new');
  await writeFile(join(folder, '.env'), 'x');
  await writeFile(join(folder, '.private', 'key'), 'x');
  await symlink(join(base, 'secret.txt'), join(folder, 'file-link'));
  await symlink(base, join(folder, 'folder-link'));
  await utimes(join(folder, 'old.pdf'), new Date(2020, 0), new Date(2020, 0));

  const files = await listAttachments(folder);
  assert.deepEqual(files.map((f) => f.path), [join('letters', 'new.txt'), 'old.pdf']);
  // Every listed path can be attached as it is.
  assert.equal((await loadAttachments(files.map((f) => f.path), folder)).length, 2);
  await assert.rejects(listAttachments(undefined), /disabled/);
});

test('refuses attachments when no folder is set', async () => {
  await assert.rejects(loadAttachments(['cv.pdf'], undefined), /disabled/);
});

test('builds the message with its attachment', async () => {
  const transport = nodemailer.createTransport({ jsonTransport: true });
  const info = await send(transport as unknown as Transport, {
    from: 'me@example.com',
    to: ['a@example.com'],
    cc: [],
    bcc: [],
    subject: 'CV',
    text: 'Attached',
    attachments: await loadAttachments(['cv.pdf'], dir),
  });
  const message = JSON.parse((info as unknown as { message: string }).message);
  assert.equal(message.subject, 'CV');
  assert.equal(message.attachments[0].filename, 'cv.pdf');
});

test('config needs a host and a complete login', () => {
  assert.throws(() => loadConfig({}), /SMTP_HOST/);
  assert.throws(() => loadConfig({ SMTP_HOST: 'h', SMTP_USER: 'u' }), /both/);
  assert.equal(loadConfig({ SMTP_HOST: 'h', SMTP_USER: 'u@x.com', SMTP_PASS: 'p' }).from, 'u@x.com');
});
