import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { Tenant } from '../models/Tenant.js';
import { User } from '../models/User.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { logActivity } from '../services/quota.js';

const router = Router();

function generateInviteCode(tenantName) {
  const prefix = tenantName
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4) || 'CLUB';
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${suffix}`;
}

function serializeUserAndTenant(user, tenant) {
  return {
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: tenant._id.toString(),
    },
    tenant: {
      id: tenant._id.toString(),
      name: tenant.name,
      inviteCode: tenant.inviteCode,
      quotaBytes: tenant.quotaBytes,
      usedBytes: tenant.usedBytes,
    },
  };
}

router.post('/register-tenant', async (req, res) => {
  try {
    const { tenantName, name, email, password } = req.body;
    if (!tenantName || !name || !email || !password) {
      return res.status(400).json({ error: 'tenantName, name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const inviteCode = generateInviteCode(tenantName);
    const tenant = await Tenant.create({
      name: tenantName.trim(),
      inviteCode,
      quotaBytes: SYSTEM_PARAMS.QUOTA_PER_TENANT_BYTES,
      usedBytes: 0,
    });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      tenantId: tenant._id,
      role: 'owner',
    });

    await logActivity({
      tenantId: tenant._id,
      userId: user._id,
      userName: user.name,
      action: 'TENANT_CREATE',
      details: `Created tenant "${tenant.name}"`,
      usedBytesAfter: 0,
    });

    const token = signToken(user);
    return res.status(201).json({ token, ...serializeUserAndTenant(user, tenant) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Registration failed' });
  }
});

router.post('/join-tenant', async (req, res) => {
  try {
    const { inviteCode, name, email, password } = req.body;
    if (!inviteCode || !name || !email || !password) {
      return res.status(400).json({ error: 'inviteCode, name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const tenant = await Tenant.findOne({ inviteCode: inviteCode.trim().toUpperCase() });
    if (!tenant) {
      return res.status(404).json({ error: 'Invalid invite code' });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      tenantId: tenant._id,
      role: 'member',
    });

    await logActivity({
      tenantId: tenant._id,
      userId: user._id,
      userName: user.name,
      action: 'TENANT_JOIN',
      details: `Joined tenant "${tenant.name}" as member`,
      usedBytesAfter: tenant.usedBytes,
    });

    const token = signToken(user);
    return res.status(201).json({ token, ...serializeUserAndTenant(user, tenant) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Join failed' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const tenant = await Tenant.findById(user.tenantId);
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }

    const token = signToken(user);
    return res.json({ token, ...serializeUserAndTenant(user, tenant) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Login failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id).select('-passwordHash');
  const tenant = await Tenant.findById(req.user.tenantId);
  if (!user || !tenant) {
    return res.status(404).json({ error: 'Session not found' });
  }
  return res.json(serializeUserAndTenant(user, tenant));
});

export default router;
