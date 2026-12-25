export interface Config {
  host: string;
  port: number;
  auth?: { user: string; pass: string };
  from: string;
  attachmentsDir?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, ATTACHMENTS_DIR: attachmentsDir } = env;
  if (!host) throw new Error('SMTP_HOST is required');
  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be a port number');
  if (Boolean(user) !== Boolean(pass)) throw new Error('Set both SMTP_USER and SMTP_PASS, or neither');
  const from = env.MAIL_FROM || user;
  if (!from) throw new Error('MAIL_FROM is required when SMTP_USER is not set');

  return { host, port, from, attachmentsDir, auth: user && pass ? { user, pass } : undefined };
}
