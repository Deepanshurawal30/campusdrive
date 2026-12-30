const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

function generateInviteCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

// Create a new tenant and become its owner
router.post('/signup', async (req, res, next) => {
  try {
    const { tenantName, name, email, password } = req.body;
    if (!tenantName || !name || !email || !password) {
      return res.status(400).json({ error: 'tenantName, name, email, and password are required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const inviteCode = generateInviteCode();
    const tenantRes = await db.query(
      `INSERT INTO tenants (name, invite_code, quota_bytes)
       VALUES ($1, $2, $3)
       RETURNING id, name, invite_code, quota_bytes`,
      [tenantName.trim(), inviteCode, config.quotaPerTenantBytes]
    );
    const tenant = tenantRes.rows[0];

    const passwordHash = await bcrypt.hash(password, 10);
    const userRes = await db.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'owner')
       RETURNING id, name, email, role, tenant_id`,
      [tenant.id, name.trim(), normalizedEmail, passwordHash]
    );
    const user = userRes.rows[0];

    await db.recordUsageSnapshot(tenant.id);
    await db.logActivity({
      tenantId: tenant.id,
      userId: user.id,
      userEmail: user.email,
      action: 'signup',
      details: `Created tenant "${tenant.name}" as owner`,
    });

    const token = signToken({
      userId: user.id,
      tenantId: tenant.id,
      tenantName: tenant.name,
      role: user.role,
      email: user.email,
      name: user.name,
    });

    return res.status(201).json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: tenant.id,
        tenantName: tenant.name,
        inviteCode: tenant.invite_code,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Join an existing tenant as member using invite code
router.post('/join', async (req, res, next) => {
  try {
    const { inviteCode, name, email, password } = req.body;
    if (!inviteCode || !name || !email || !password) {
      return res.status(400).json({ error: 'inviteCode, name, email, and password are required.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const tenantRes = await db.query(
      'SELECT id, name, invite_code, quota_bytes FROM tenants WHERE invite_code = $1',
      [inviteCode.trim().toUpperCase()]
    );
    if (tenantRes.rows.length === 0) {
      return res.status(404).json({ error: 'Invalid invite code. Please check with your tenant owner.' });
    }
    const tenant = tenantRes.rows[0];

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userRes = await db.query(
      `INSERT INTO users (tenant_id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'member')
       RETURNING id, name, email, role, tenant_id`,
      [tenant.id, name.trim(), normalizedEmail, passwordHash]
    );
    const user = userRes.rows[0];

    await db.logActivity({
      tenantId: tenant.id,
      userId: user.id,
      userEmail: user.email,
      action: 'join',
      details: `Joined tenant "${tenant.name}" as member`,
    });

    const token = signToken({
      userId: user.id,
      tenantId: tenant.id,
      tenantName: tenant.name,
      role: user.role,
      email: user.email,
      name: user.name,
    });

    return res.status(201).json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: tenant.id,
        tenantName: tenant.name,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Login
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.password_hash, u.role, u.tenant_id,
              t.name AS tenant_name, t.invite_code
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       WHERE u.email = $1`,
      [normalizedEmail]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken({
      userId: user.id,
      tenantId: user.tenant_id,
      tenantName: user.tenant_name,
      role: user.role,
      email: user.email,
      name: user.name,
    });

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenant_id,
        tenantName: user.tenant_name,
        inviteCode: user.role === 'owner' ? user.invite_code : undefined,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// Current user profile
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.tenant_id,
              t.name AS tenant_name, t.invite_code
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       WHERE u.id = $1 AND u.tenant_id = $2`,
      [req.user.id, req.user.tenantId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const u = rows[0];
    return res.json({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      tenantId: u.tenant_id,
      tenantName: u.tenant_name,
      inviteCode: u.role === 'owner' ? u.invite_code : undefined,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
