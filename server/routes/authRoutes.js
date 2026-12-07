const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { authenticate } = require('../middleware/auth');
const router = express.Router();

// Register (FR-1, NFR-7)
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields required' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, points, level',
      [name, email, hash]
    );
    const token = jwt.sign({ id: rows[0].id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ user: rows[0], token });
  } catch (err) {
    res.status(400).json({ error: 'Email already registered' });
  }
});

// Login (FR-3)
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });

  const user = rows[0];
  if (!user.is_active) return res.status(403).json({ error: 'Account deactivated' });

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, points: user.points, level: user.level }
  });
});

// Create Project (FR-5)
router.post('/projects', authenticate, async (req, res) => {
  const { name, description, public_display = true, gamification_enabled = true } = req.body;
  const { rows } = await db.query(
    'INSERT INTO projects (name, description, owner_id, public_display, gamification_enabled) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [name, description, req.user.id, public_display, gamification_enabled]
  );
  await db.query(
    'INSERT INTO memberships (user_id, project_id, role) VALUES ($1, $2, $3)',
    [req.user.id, rows[0].id, 'Project Manager']
  );
  res.status(201).json(rows[0]);
});

// Invite Member by Email (FR-5)
router.post('/projects/:projectId/invite', authenticate, async (req, res) => {
  const { email, role } = req.body;
  const userRes = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (!userRes.rows.length) return res.status(404).json({ error: 'User not found' });

  await db.query(
    'INSERT INTO memberships (user_id, project_id, role) VALUES ($1, $2, $3) ON CONFLICT (user_id, project_id) DO UPDATE SET role = $3',
    [userRes.rows[0].id, req.params.projectId, role || 'Developer']
  );
  res.json({ message: 'Member added to project' });
});

module.exports = router;