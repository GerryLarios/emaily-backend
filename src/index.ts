#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadConfig } from './config.ts';
import { Drafts } from './drafts.ts';
import { createTransport } from './mail.ts';
import { createServer } from './server.ts';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

try {
  const config = loadConfig();
  const drafts = new Drafts();
  const transport = createTransport(config);
  // stdout carries the protocol, so only stderr may be used for messages.
  serveStdio(() => createServer(config, drafts, transport, version));
} catch (error) {
  console.error(`emaily-mcp: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
