const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// 1. Register New User (FR-1, NFR-7)
router.post('/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, points, level`,
      [name, email.toLowerCase().trim(), hash]
    );

    const token = jwt.sign({ id: rows[0].id }, process.env.JWT_SECRET, {
      expiresIn: '7d',
    });

    res.status(201).json({ user: rows[0], token });
  } catch (err) {
    console.error('REGISTER ERROR:', err.message);
    if (err.code === '23505') {
      return res.status(400).json({ error: 'Email already registered' });
    }
    res.status(400).json({ error: err.message });
  }
});

// 2. Login User (FR-3, FR-7)
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [
      email.toLowerCase().trim(),
    ]);

    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Account deactivated by Administrator (FR-7)' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, {
      expiresIn: '7d',
    });

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        points: user.points,
        level: user.level,
      },
    });
  } catch (err) {
    console.error('LOGIN ERROR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// 3. Create a New Project (FR-5)
router.post('/projects', authenticate, async (req, res) => {
  const {
    name,
    description = '',
    public_display = true,
    gamification_enabled = true,
  } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Project name is required' });
  }

  try {
    const { rows } = await db.query(
      `INSERT INTO projects (name, description, owner_id, public_display, gamification_enabled)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, description, req.user.id, public_display, gamification_enabled]
    );

    await db.query(
      `INSERT INTO memberships (user_id, project_id, role)
       VALUES ($1, $2, $3)`,
      [req.user.id, rows[0].id, 'Project Manager']
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('CREATE PROJECT ERROR:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// 4. Invite Member to Project by Email (FR-5)
router.post('/projects/:projectId/invite', authenticate, async (req, res) => {
  const { email, role } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Member email is required' });
  }

  try {
    const userRes = await db.query('SELECT id FROM users WHERE email = $1', [
      email.toLowerCase().trim(),
    ]);

    if (!userRes.rows.length) {
      return res.status(404).json({ error: 'User not found. Ask them to register first.' });
    }

    await db.query(
      `INSERT INTO memberships (user_id, project_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, project_id) DO UPDATE SET role = $3`,
      [userRes.rows[0].id, req.params.projectId, role || 'Developer']
    );

    res.json({ message: 'Member added to project successfully' });
  } catch (err) {
    console.error('INVITE MEMBER ERROR:', err.message);
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;