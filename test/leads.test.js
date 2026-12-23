
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('health check responds', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });
  } finally {
    await t.close();
  }
});

test('enquiry form creates a lead and sends a thank-you email', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Test Person', email: 'test@mail.example', message: 'Hello' },
    });
    assert.equal(res.status, 201);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});

test('enquiry form rejects a missing email', async () => {
  const t = await startTestServer();
  try {
    const res = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'A', message: 'Hi' },
    });
    assert.equal(res.status, 400);
  } finally {
    await t.close();
  }
});

test('admin can list leads', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'A', email: 'a@mail.example', message: 'Hi' },
    });
    const res = await t.request('/api/leads', { userId: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
  } finally {
    await t.close();
  }
});

test('sales manager can only list sales team leads', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'manager', team: 'sales' });

    await t.request('/api/leads', {
      method: 'POST',
      body: {
        name: 'Sales Lead',
        email: 'sales@mail.example',
        message: 'Sales enquiry',
        team: 'sales',
      },
    });

    await t.request('/api/leads', {
      method: 'POST',
      body: {
        name: 'Accounts Lead',
        email: 'accounts@mail.example',
        message: 'Accounts enquiry',
        team: 'accounts',
      },
    });

    const res = await t.request('/api/leads', { userId: 1 });

    assert.equal(res.status, 200);
    assert.equal(res.body.length, 1);
    assert.equal(res.body[0].team, 'sales');
  } finally {
    await t.close();
  }
});


test('dashboard today count is shared across app instances', async () => {
  const t = await startTestServer();

  try {
    const { createApp } = await import('../server/app.js');
    const { createMailer } = await import('../server/lib/mailer.js');

    // Start another application instance using the same database.
    const app = createApp({
      db: t.db,
      mailer: createMailer(t.db, { delayMs: 0 }),
    });

    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      await t.request('/api/leads', {
        method: 'POST',
        body: {
          name: 'Test Lead',
          email: 'test2@mail.example',
          message: 'Testing shared counter',
        },
      });

      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/stats`,
      );

      const stats = await response.json();

      assert.equal(stats.leadsToday, 1);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await t.close();
  }
});


test('leads list uses a limited number of database queries', async () => {
  const t = await startTestServer();

  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });

    // Create 5 leads before counting queries.
    for (let i = 1; i <= 5; i++) {
      t.db.prepare(`
        INSERT INTO leads (name, email, message)
        VALUES (?, ?, ?)
      `).run(`Lead ${i}`, `lead${i}@test.example`, 'Test enquiry');
    }

    let selectQueries = 0;
    const originalPrepare = t.db.prepare.bind(t.db);

    const trackedDb = {
      prepare(sql) {
        if (/^\s*SELECT\b/i.test(sql)) {
          selectQueries++;
        }
        return originalPrepare(sql);
      },
    };

    const { createApp } = await import('../server/app.js');
    const app = createApp({
      db: trackedDb,
    });

    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/leads`,
        { headers: { 'x-user-id': '1' } },
      );

      assert.equal(response.status, 200);
      assert.equal(selectQueries, 2);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await t.close();
  }
});


test('duplicate submission creates only one lead and one thank-you email', async () => {
  const t = await startTestServer();

  try {
    const submission = {
      name: 'Test Customer',
      email: 'customer@example.com',
      message: 'I need more information',
      team: 'sales',
      submission_id: 'duplicate-test-001',
    };

    const first = await t.request('/api/leads', {
      method: 'POST',
      body: submission,
    });

    const second = await t.request('/api/leads', {
      method: 'POST',
      body: submission,
    });

    const leadCount = t.db.prepare(
      'SELECT COUNT(*) AS count FROM leads WHERE submission_id = ?'
    ).get('duplicate-test-001').count;

    const emailCount = t.db.prepare(
      'SELECT COUNT(*) AS count FROM outbox WHERE to_addr = ?'
    ).get('customer@example.com').count;

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(leadCount, 1);
    assert.equal(emailCount, 1);
  } finally {
    await t.close();
  }
});

