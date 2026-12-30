const fs = require('fs');
const path = require('path');

const paramsPath = path.resolve(__dirname, '../../config/system_parameters.json');
const params = JSON.parse(fs.readFileSync(paramsPath, 'utf-8'));

module.exports = {
  problem: params.problem,
  projectName: params.project_name,
  rollNo: process.env.ROLL_NO || params.roll_no,
  quotaPerTenantMb: params.quota_per_tenant_mb,
  quotaPerTenantBytes: params.quota_per_tenant_bytes,
  shareLinkExpiryMinutes: params.share_link_expiry_minutes,
  maxVersionsKept: params.max_versions_kept,
  allowedExtensions: params.allowed_extensions,
  allowedMimeTypes: params.allowed_mime_types,
  port: Number(process.env.PORT) || 8000,
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-in-production',
  corsAllowedOrigin: process.env.CORS_ALLOWED_ORIGIN || '*',
  supabaseBucket: process.env.SUPABASE_STORAGE_BUCKET || 'campusdrive-files',
};
