import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Drafts } from '../src/drafts.ts';
import type { Email } from '../src/mail.ts';

const email: Email = { from: 'me@example.com', to: ['a@example.com'], cc: [], bcc: [], subject: 'Hi', text: 'Hello', attachments: [] };
const claimed = { to: ['a@example.com'], cc: [], bcc: [], subject: 'Hi' };

test('a draft cannot be sent without a preview', () => {
  assert.throws(() => new Drafts().take('made-up', claimed), /No such draft/);
});

test('a draft is sent once', () => {
  const drafts = new Drafts();
  const id = drafts.add(email);
  assert.equal(drafts.take(id, claimed), email);
  assert.throws(() => drafts.take(id, claimed), /No such draft/);
});

test('a draft expires after 30 minutes', () => {
  let now = 0;
  const drafts = new Drafts(() => now);
  const id = drafts.add(email);
  now = 30 * 60 * 1000;
  assert.throws(() => drafts.take(id, claimed), /No such draft/);
});

test('changed or hidden recipients and subjects are refused', () => {
  const drafts = new Drafts();
  const id = drafts.add({ ...email, bcc: ['secret@example.com'] });
  assert.throws(() => drafts.take(id, claimed), /bcc/);
  const full = { ...claimed, bcc: ['secret@example.com'] };
  assert.throws(() => drafts.take(id, { ...full, to: ['b@example.com'] }), /to/);
  assert.throws(() => drafts.take(id, { ...full, subject: 'Other' }), /subject/);
  assert.ok(drafts.take(id, full));
});
