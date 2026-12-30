const jwt = require('jsonwebtoken');
const config = require('../config');

function signToken(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '24h' });
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.user = {
      id: decoded.userId,
      tenantId: decoded.tenantId,
      tenantName: decoded.tenantName,
      role: decoded.role,
      email: decoded.email,
      name: decoded.name,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function requireSameTenantParam(paramName = 'id') {
  return (req, res, next) => {
    const requestedTenantId = req.params[paramName];
    if (requestedTenantId !== req.user.tenantId) {
      return res.status(403).json({
        error: 'Tenant isolation violation: you cannot access another tenant\'s resources.',
      });
    }
    return next();
  };
}

module.exports = {
  signToken,
  requireAuth,
  requireSameTenantParam,
};
