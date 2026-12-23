
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDb } from '../server/db.js';

test('migration 004 restores existing note content', () => {
  const db = openDb(':memory:');

  try {
    const migration = (name) =>
      readFileSync(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8');

    // Apply migrations 001 and 002.
    db.exec(migration('001_init.sql'));
    db.exec(migration('002_notes.sql'));

    // Create sample user and lead.
    db.prepare(`
      INSERT INTO users (id, name, email, role, team)
      VALUES (1, 'Test User', 'test@example.com', 'admin', 'sales')
    `).run();

    db.prepare(`
      INSERT INTO leads (id, name, email, message)
      VALUES (1, 'Test Lead', 'lead@example.com', 'Test message')
    `).run();

    // Add an old note before migration 003.
    db.prepare(`
      INSERT INTO notes (lead_id, author_id, body)
      VALUES (1, 1, 'Important old note')
    `).run();

    // Apply the original migration 003.
    db.exec(migration('003_notes_content.sql'));

    // Apply the new corrective migration 004.
    db.exec(migration('004_fix_existing_note_content.sql'));

    const note = db.prepare(
      'SELECT body, content FROM notes WHERE lead_id = 1'
    ).get();

    assert.equal(note.content, 'Important old note');
    assert.equal(note.body, 'Important old note');
  } finally {
    db.close();
  }
});
