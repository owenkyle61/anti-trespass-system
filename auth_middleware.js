const jwt = require('jsonwebtoken');
require('dotenv').config();
const secret = process.env.JWT_SECRET || 'StrongSecret';

function getToken(req) {
  if (!req.headers.authorization) return null;
  const parts = req.headers.authorization.split(' ');
  if (parts.length !== 2) return null;
  return parts[1];
}

function requireAuth(req, res, next) {
  const token = getToken(req);
  if (!token) return res.status(401).json({ error: 'no token' });
  try {
    req.user = jwt.verify(token, secret);
    next();
  } catch {
    return res.status(401).json({ error: 'invalid token' });
  }
}

function allowRoles(roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'no user' });
    if (roles.includes(req.user.role) || req.user.role === 'admin') return next();
    return res.status(403).json({ error: 'forbidden' });
  };
}

module.exports = { requireAuth, allowRoles };
