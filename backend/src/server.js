require('dotenv').config();
const { execSync } = require('child_process');
const express = require('express');
const cors = require('cors');
const config = require('./config');

const authRoutes = require('./routes/auth');
const fileRoutes = require('./routes/files');
const tenantRoutes = require('./routes/tenants');
const shareRoutes = require('./routes/share');

const app = express();

function getCommitSha() {
  const envCommit = process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT;
  if (envCommit) return envCommit.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

app.use(
  cors({
    origin: config.corsAllowedOrigin === '*' ? true : config.corsAllowedOrigin,
    credentials: true,
  })
);
app.use(express.json());

// Mandatory hackathon health endpoint
app.get('/health', (_req, res) => {
  res.json({
    roll_no: config.rollNo,
    problem: config.problem,
    commit: getCommitSha(),
  });
});

// Public metadata endpoint so UI always reflects single config file
app.get('/api/config', (_req, res) => {
  res.json({
    projectName: config.projectName,
    quotaPerTenantMb: config.quotaPerTenantMb,
    quotaPerTenantBytes: config.quotaPerTenantBytes,
    shareLinkExpiryMinutes: config.shareLinkExpiryMinutes,
    maxVersionsKept: config.maxVersionsKept,
    allowedExtensions: config.allowedExtensions,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/s', shareRoutes);

// Central error handler
app.use((err, _req, res, _next) => {
  console.error('[CampusDrive Error]', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: `File exceeds the maximum tenant quota of ${config.quotaPerTenantMb} MB.`,
    });
  }
  return res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(config.port, () => {
  console.log(`${config.projectName} API listening on port ${config.port} (problem ${config.problem})`);
});
