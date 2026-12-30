import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { SYSTEM_PARAMS } from '../src/config/systemParams.js';

test('SYSTEM_PARAMS match Problem 3 requirements', () => {
  assert.equal(SYSTEM_PARAMS.QUOTA_PER_TENANT_MB, 15);
  assert.equal(SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES, 15 * 1024 * 1024);
  assert.equal(SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES, 10);
  assert.equal(SYSTEM_PARAMS.VERSIONS_KEPT, 3);
  assert.deepEqual(SYSTEM_PARAMS.ALLOWED_EXTENSIONS, ['pdf', 'png', 'jpg', 'docx']);
});

test('GET /health returns required JSON shape', async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.roll_no, '2500320100422');
    assert.equal(body.problem, 3);
    assert.equal(typeof body.commit, 'string');
    assert.ok(body.commit.length > 0);
  } finally {
    server.close();
  }
});

test('GET /api/config returns non-secret system parameters', async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/config`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.quotaMB, 15);
    assert.equal(body.shareLinkExpiryMinutes, 10);
    assert.equal(body.versionsKept, 3);
  } finally {
    server.close();
  }
});
