import { FileModel } from '../models/File.js';
import { Tenant } from '../models/Tenant.js';
import { ActivityLog } from '../models/ActivityLog.js';

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Recomputes a tenant's usedBytes from all active file versions,
 * counting each unique contentHash once (deduplication-aware).
 */
export async function recomputeTenantUsedBytes(tenantId) {
  const files = await FileModel.find({ tenantId }).select('versions').lean();
  const seenHashes = new Map();

  for (const file of files) {
    for (const v of file.versions) {
      if (!seenHashes.has(v.contentHash)) {
        seenHashes.set(v.contentHash, v.sizeBytes);
      }
    }
  }

  let totalBytes = 0;
  for (const size of seenHashes.values()) {
    totalBytes += size;
  }

  await Tenant.findByIdAndUpdate(tenantId, { usedBytes: totalBytes });
  return totalBytes;
}

/**
 * Checks whether a storageKey is still referenced by any version in the tenant.
 */
export async function isStorageKeyReferenced(tenantId, storageKey) {
  const match = await FileModel.exists({
    tenantId,
    'versions.storageKey': storageKey,
  });
  return Boolean(match);
}

/**
 * Writes an entry to the tenant activity log (and powers the usage-over-time chart).
 */
export async function logActivity({ tenantId, userId, userName, action, fileName = null, details = '', usedBytesAfter = 0 }) {
  return ActivityLog.create({
    tenantId,
    userId,
    userName,
    action,
    fileName,
    details,
    usedBytesAfter,
  });
}
