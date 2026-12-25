import { randomUUID } from 'node:crypto';
import type { Email } from './mail.ts';

const TTL_MS = 30 * 60 * 1000;
const MAX_DRAFTS = 20;

/** What the caller says it is sending. It has to match what was previewed. */
export interface Envelope {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
}

const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export class Drafts {
  #drafts = new Map<string, { email: Email; expires: number }>();
  #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  add(email: Email): string {
    // Attachments are held in memory, so drop the oldest draft when full.
    if (this.#drafts.size >= MAX_DRAFTS) this.#drafts.delete(this.#drafts.keys().next().value!);
    const id = randomUUID();
    this.#drafts.set(id, { email, expires: this.#now() + TTL_MS });
    return id;
  }

  /** Returns the draft if it exists, has not expired and matches. Does not use it up. */
  check(id: string, claimed: Envelope): Email {
    const draft = this.#drafts.get(id);
    if (!draft || draft.expires <= this.#now()) {
      this.#drafts.delete(id);
      throw new Error('No such draft: it was already sent, expired or never existed. Call preview_email again.');
    }
    const { email } = draft;
    const wrong = (['to', 'cc', 'bcc'] as const).filter((field) => !same(email[field], claimed[field]));
    const fields: string[] = email.subject === claimed.subject ? wrong : [...wrong, 'subject'];
    if (fields.length) throw new Error(`Does not match the preview: ${fields.join(', ')}. Nothing was sent.`);
    return email;
  }

  /** Like check, but also removes the draft so it cannot be sent twice. */
  take(id: string, claimed: Envelope): Email {
    const email = this.check(id, claimed);
    this.#drafts.delete(id);
    return email;
  }
}
