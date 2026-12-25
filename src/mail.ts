import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import nodemailer from 'nodemailer';
import type { Config } from './config.ts';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const DISABLED = 'Attachments are disabled. Set ATTACHMENTS_DIR to allow them.';

export interface Attachment {
  filename: string;
  content: Buffer;
}

export interface Email {
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  references?: string[];
  attachments: Attachment[];
}

export interface FileInfo {
  path: string;
  size: number;
  modified: Date;
}

/** Files under `dir`, newest first. Hidden entries and symlinks are skipped. */
export async function listAttachments(dir: string | undefined): Promise<FileInfo[]> {
  if (!dir) throw new Error(DISABLED);
  const root = await realpath(dir);
  const files: FileInfo[] = [];

  async function walk(folder: string) {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = join(folder, entry.name);
      // A symlink is neither a file nor a directory here, so it is never followed.
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) {
        const { size, mtime } = await stat(join(root, path));
        files.push({ path, size, modified: mtime });
      }
    }
  }

  await walk('');
  return files.sort((a, b) => b.modified.getTime() - a.modified.getTime());
}

/** Reads files from inside `dir` only. Symlinks are resolved before the check. */
export async function loadAttachments(paths: string[], dir: string | undefined): Promise<Attachment[]> {
  if (!paths.length) return [];
  if (!dir) throw new Error(DISABLED);

  const root = await realpath(dir);
  const attachments: Attachment[] = [];
  let total = 0;

  for (const path of paths) {
    const file = await realpath(resolve(root, path)).catch(() => {
      throw new Error(`Attachment not found: ${path}`);
    });
    const inside = relative(root, file);
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
      throw new Error(`Attachment is outside ATTACHMENTS_DIR: ${path}`);
    }
    const info = await stat(file);
    if (!info.isFile()) throw new Error(`Attachment is not a file: ${path}`);
    total += info.size;
    if (total > MAX_ATTACHMENT_BYTES) throw new Error('Attachments are larger than 20 MB in total');
    attachments.push({ filename: basename(path), content: await readFile(file) });
  }
  return attachments;
}

export function createTransport(config: Config) {
  const secure = config.port === 465;
  const local = ['localhost', '127.0.0.1', '::1'].includes(config.host);
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure,
    // Never send the password or the mail unencrypted to a remote server.
    requireTLS: !secure && !local,
    auth: config.auth,
  });
}

export type Transport = Pick<ReturnType<typeof createTransport>, 'sendMail'>;

export function send(transport: Transport, email: Email) {
  return transport.sendMail({ ...email, disableFileAccess: true, disableUrlAccess: true });
}

export function render(email: Email): string {
  return [
    `From: ${email.from}`,
    `To: ${email.to.join(', ')}`,
    email.cc.length ? `Cc: ${email.cc.join(', ')}` : '',
    email.bcc.length ? `Bcc: ${email.bcc.join(', ')}` : '',
    `Subject: ${email.subject}`,
    email.inReplyTo ? `In-Reply-To: ${email.inReplyTo}` : '',
    email.references?.length ? `References: ${email.references.join(' ')}` : '',
    ...email.attachments.map((a) => `Attachment: ${a.filename} (${a.content.length} bytes)`),
  ]
    .filter(Boolean)
    .join('\n')
    .concat('\n\n', email.text);
}
