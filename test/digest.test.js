
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';
import { createMailer } from '../server/lib/mailer.js';
import { runDigest } from '../server/lib/digest.js';

test('daily digest includes late-night leads from the previous IST day', async () => {
  const t = await startTestServer();

  try {
    // Lead created at 11:30 PM IST on 22 December.
    t.db.prepare(`
      INSERT INTO leads (name, email, message, created_at)
      VALUES (?, ?, ?, ?)
    `).run(
      'Late Night Lead',
      'late@mail.example',
      'Submitted late at night',
      '2026-12-22T18:00:00.000Z',
    );

    // Digest runs at 9:00 AM IST on 23 December.
    const result = await runDigest(
      t.db,
      createMailer(t.db, { delayMs: 0 }),
      new Date('2026-12-23T03:30:00.000Z'),
    );

    assert.equal(result.date, '2026-12-22');
    assert.equal(result.count, 1);
    assert.equal(result.leads[0].name, 'Late Night Lead');

    const email = t.db.prepare('SELECT * FROM outbox').get();
    assert.ok(email.body.includes('Late Night Lead'));
  } finally {
    await t.close();
  }
});
