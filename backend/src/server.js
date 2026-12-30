import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { execSync } from 'child_process';
import { connectDB } from './config/db.js';
import { APP_META, SYSTEM_PARAMS } from './config/systemParams.js';
import authRoutes from './routes/auth.js';
import tenantRoutes from './routes/tenants.js';
import fileRoutes from './routes/files.js';
import shareRoutes from './routes/share.js';

function resolveCommitSha() {
  if (process.env.RENDER_GIT_COMMIT) return process.env.RENDER_GIT_COMMIT.slice(0, 7);
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  if (process.env.GIT_COMMIT && process.env.GIT_COMMIT !== 'local') return process.env.GIT_COMMIT.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'local';
  }
}

const COMMIT_SHA = resolveCommitSha();

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',') : '*',
      credentials: true,
    })
  );
  app.use(express.json());

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  // Mandatory /health endpoint (works without waiting for DB)
  app.get('/health', (_req, res) => {
    res.json({
      roll_no: APP_META.ROLL_NO,
      problem: APP_META.PROBLEM,
      commit: COMMIT_SHA,
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      quotaMB: SYSTEM_PARAMS.QUOTA_PER_TENANT_MB,
      shareLinkExpiryMinutes: SYSTEM_PARAMS.SHARE_LINK_EXPIRY_MINUTES,
      versionsKept: SYSTEM_PARAMS.VERSIONS_KEPT,
      allowedExtensions: SYSTEM_PARAMS.ALLOWED_EXTENSIONS,
    });
  });

  // Ensure MongoDB is connected on serverless cold starts
  if (process.env.NODE_ENV !== 'test') {
    app.use(async (_req, res, next) => {
      try {
        await connectDB();
        next();
      } catch (err) {
        res.status(500).json({ error: `Database connection failed: ${err.message}` });
      }
    });
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/tenants', tenantRoutes);
  app.use('/api/files', fileRoutes);
  app.use('/s', shareRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  return app;
}

const app = createApp();
export default app;

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  connectDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`CampusDrive API listening on port ${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Startup failed:', err);
      process.exit(1);
    });
}
