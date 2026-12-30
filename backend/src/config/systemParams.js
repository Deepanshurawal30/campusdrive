/**
 * Central System Parameters for CampusDrive (Problem 3).
 * All problem-specified limits live here so they are easy to inspect and update.
 */
export const SYSTEM_PARAMS = {
  QUOTA_PER_TENANT_MB: 15,
  QUOTA_PER_TENANT_BYTES: 15 * 1024 * 1024, // 15 MB
  SHARE_LINK_EXPIRY_MINUTES: 10,
  SHARE_LINK_EXPIRY_MS: 10 * 60 * 1000, // 10 minutes
  VERSIONS_KEPT: 3, // Older versions are pruned automatically
  ALLOWED_EXTENSIONS: ['pdf', 'png', 'jpg', 'docx'],
  ALLOWED_MIME_TYPES: {
    pdf: ['application/pdf'],
    png: ['image/png'],
    jpg: ['image/jpeg', 'image/jpg'],
    docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
};

export const APP_META = {
  ROLL_NO: process.env.ROLL_NO || '2500320100422',
  PROBLEM: Number(process.env.PROBLEM_NO || 3),
};
