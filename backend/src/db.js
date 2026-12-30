const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
  max: 10,
});

async function query(text, params) {
  return pool.query(text, params);
}

async function getTenantUsedBytes(tenantId) {
  const { rows } = await pool.query(
    'SELECT COALESCE(SUM(size_bytes), 0)::BIGINT AS used_bytes FROM tenant_blobs WHERE tenant_id = $1',
    [tenantId]
  );
  return Number(rows[0].used_bytes);
}

async function recordUsageSnapshot(tenantId) {
  const usedBytes = await getTenantUsedBytes(tenantId);
  await pool.query(
    'INSERT INTO usage_snapshots (tenant_id, used_bytes) VALUES ($1, $2)',
    [tenantId, usedBytes]
  );
  return usedBytes;
}

async function logActivity({ tenantId, userId, userEmail, action, fileName = null, details = null }) {
  await pool.query(
    `INSERT INTO activity_logs (tenant_id, user_id, user_email, action, file_name, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [tenantId, userId || null, userEmail || null, action, fileName, details]
  );
}

async function cleanupOrphanBlobs(tenantId, storage) {
  const { rows } = await pool.query(
    `SELECT b.id, b.storage_key
     FROM tenant_blobs b
     WHERE b.tenant_id = $1
       AND NOT EXISTS (SELECT 1 FROM file_versions fv WHERE fv.blob_id = b.id)`,
    [tenantId]
  );

  for (const blob of rows) {
    try {
      await storage.deleteObject(blob.storage_key);
    } catch (err) {
      console.error('Failed to delete orphan object from cloud storage:', blob.storage_key, err.message);
    }
    await pool.query('DELETE FROM tenant_blobs WHERE id = $1', [blob.id]);
  }
}

module.exports = {
  pool,
  query,
  getTenantUsedBytes,
  recordUsageSnapshot,
  logActivity,
  cleanupOrphanBlobs,
};
