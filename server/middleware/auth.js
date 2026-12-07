const jwt = require('jsonwebtoken');
const db = require('../db');

const authenticate = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Authentication required' });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await db.query('SELECT id, name, email, is_active FROM users WHERE id = $1', [decoded.id]);
    if (!rows.length || !rows[0].is_active) {
      return res.status(403).json({ error: 'Account deactivated or not found (FR-7)' });
    }
    req.user = rows[0];
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

const requireProjectMember = async (req, res, next) => {
  const projectId = req.params.projectId || req.body.project_id;
  const { rows } = await db.query(
    'SELECT role FROM memberships WHERE user_id = $1 AND project_id = $2',
    [req.user.id, projectId]
  );
  if (!rows.length) {
    return res.status(403).json({ error: 'Access denied: Not a project member (NFR-9)' });
  }
  req.projectRole = rows[0].role;
  next();
};

module.exports = { authenticate, requireProjectMember };