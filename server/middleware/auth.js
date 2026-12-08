const jwt = require('jsonwebtoken');
const db = require('../db');

// 1. Verify JWT Token & Active Account (FR-3, FR-7)
const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await db.query(
      'SELECT id, name, email, is_active, points, level FROM users WHERE id = $1',
      [decoded.id]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({ error: 'Invalid or deactivated user account' });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

// 2. Project-Level RBAC Enforcement (FR-4, FR-6)
const authorizeProjectRole = (allowedRoles = []) => {
  return async (req, res, next) => {
    const projectId = req.params.projectId || req.body.project_id;
    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    try {
      const { rows } = await db.query(
        'SELECT role FROM memberships WHERE user_id = $1 AND project_id = $2',
        [req.user.id, projectId]
      );

      if (!rows.length) {
        return res.status(403).json({ error: 'Access denied: Not a member of this project' });
      }

      const userRole = rows[0].role;
      if (allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
        return res.status(403).json({
          error: `Role '${userRole}' is not permitted to perform this action`,
        });
      }

      req.projectRole = userRole;
      next();
    } catch (err) {
      console.error('RBAC ERROR:', err.message);
      res.status(500).json({ error: 'Authorization check failed' });
    }
  };
};

module.exports = {
  authenticate,
  authorizeProjectRole,
  requireProjectMember: authorizeProjectRole(),
  requireProjectRole: authorizeProjectRole,
};