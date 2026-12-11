import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newDb } from 'pg-mem';
import { createApp } from '../src/app.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function createTestServer() {
  const mem = newDb();
  const { Pool } = mem.adapters.createPg();
  const db = new Pool();

  const schemaSql = await fs.readFile(path.resolve(__dirname, '../../database/schema.sql'), 'utf8');
  await db.query(schemaSql);

  const app = createApp(db, { authoritySetupKey: 'TEST-KEY-2026' });
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return { db, server, baseUrl };
}

test('Full role-based security, image upload, and CRUD workflow in Node + PostgreSQL', async () => {
  const { server, baseUrl } = await createTestServer();
  try {
    // 1. Setup status initially false
    let res = await fetch(`${baseUrl}/auth/setup-status`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).authority_exists, false);

    // 2. Public signup cannot create admin/authority account
    res = await fetch(`${baseUrl}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sneaky User',
        email: 'sneaky@example.com',
        password: 'Password123',
        role: 'admin',
      }),
    });
    assert.equal(res.status, 403);

    // 3. Citizen signup works
    res = await fetch(`${baseUrl}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Sam Citizen',
        email: 'sam@example.com',
        password: 'Password123',
      }),
    });
    assert.equal(res.status, 201);
    const citizenAuth = await res.json();
    assert.equal(citizenAuth.user.role, 'citizen');
    const citizenToken = citizenAuth.access_token;

    // 4. Authority setup fails with wrong key, succeeds with valid key, then locks
    res = await fetch(`${baseUrl}/auth/setup-authority`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad Admin',
        email: 'bad@civic.gov',
        password: 'Password123',
        department_title: 'HQ',
        setup_key: 'WRONG',
      }),
    });
    assert.equal(res.status, 403);

    res = await fetch(`${baseUrl}/auth/setup-authority`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Chief Authority',
        email: 'chief@civic.gov',
        password: 'Password123',
        department_title: 'Municipal HQ',
        setup_key: 'TEST-KEY-2026',
      }),
    });
    assert.equal(res.status, 201);
    const authData = await res.json();
    assert.equal(authData.user.role, 'admin');
    const adminToken = authData.access_token;

    res = await fetch(`${baseUrl}/auth/setup-authority`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Second Admin',
        email: 'second@civic.gov',
        password: 'Password123',
        department_title: 'HQ',
        setup_key: 'TEST-KEY-2026',
      }),
    });
    assert.equal(res.status, 403);

    // 5. Authority creates Government Organization (CRUD)
    res = await fetch(`${baseUrl}/organizations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'Public Works Department',
        code: 'PWD',
        category_specialty: 'Roads',
        contact_email: 'pwd@civic.gov',
        contact_phone: '1800-111-222',
        head_officer: 'Er. Verma',
        zone: 'Central',
      }),
    });
    assert.equal(res.status, 201);
    const org = await res.json();

    // 6. Citizen reports an issue with uploaded image (FormData)
    const form = new FormData();
    form.append('title', 'Pothole near Central Park');
    form.append('description', 'Deep pothole causing severe traffic delays.');
    form.append('category', 'Roads');
    form.append('location', 'Cedar Ave, Ward 4');
    form.append('priority', 'High');
    form.append(
      'photo',
      new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }),
      'pothole.png'
    );

    res = await fetch(`${baseUrl}/issues`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
      body: form,
    });
    assert.equal(res.status, 201);
    const citizenIssue = await res.json();
    assert.ok(citizenIssue.image_url.startsWith('/uploads/'));

    // Verify uploaded image is retrievable
    res = await fetch(`${baseUrl}${citizenIssue.image_url}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');

    // 7. Authority can also report an issue directly
    const adminForm = new FormData();
    adminForm.append('title', 'Inspection Drain Issue');
    adminForm.append('description', 'Blocked drain spotted during ward audit.');
    adminForm.append('category', 'Sanitation');
    adminForm.append('location', 'Market Street');
    res = await fetch(`${baseUrl}/issues`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: adminForm,
    });
    assert.equal(res.status, 201);
    const adminIssue = await res.json();

    // 8. Citizen updates and upvotes their issue
    res = await fetch(`${baseUrl}/issues/${citizenIssue.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citizenToken}` },
      body: JSON.stringify({
        title: 'Pothole near Central Park (Updated)',
        description: 'Deep pothole causing severe traffic delays for buses.',
        category: 'Roads',
        location: 'Cedar Ave, Ward 4',
        priority: 'Critical',
      }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).priority, 'Critical');

    res = await fetch(`${baseUrl}/issues/${citizenIssue.id}/upvote`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).upvote_count, 1);

    // 9. Authority assigns task to PWD -> updates task to Completed -> issue auto-resolves
    res = await fetch(`${baseUrl}/assignments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        issue_id: citizenIssue.id,
        organization_id: org.id,
        task_title: 'Resurface Cedar Ave',
        instructions: 'Patch and compact road surface.',
      }),
    });
    assert.equal(res.status, 201);
    const task = await res.json();

    res = await fetch(`${baseUrl}/assignments/${task.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        organization_id: org.id,
        task_title: 'Resurface Cedar Ave',
        instructions: 'Patch and compact road surface.',
        task_status: 'Completed',
        progress_percent: 100,
        resolution_notes: 'Completed overnight resurfacing.',
      }),
    });
    assert.equal(res.status, 200);

    res = await fetch(`${baseUrl}/issues/${citizenIssue.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const detail = await res.json();
    assert.equal(detail.status, 'Resolved');
    assert.equal(detail.assigned_organization_name, 'Public Works Department');
    assert.ok(detail.history.length >= 4);

    // 10. Deletes work cleanly
    res = await fetch(`${baseUrl}/assignments/${task.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 204);

    res = await fetch(`${baseUrl}/organizations/${org.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 204);

    res = await fetch(`${baseUrl}/issues/${citizenIssue.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${citizenToken}` },
    });
    assert.equal(res.status, 204);

    res = await fetch(`${baseUrl}/issues/${adminIssue.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(res.status, 204);
  } finally {
    server.close();
  }
});
