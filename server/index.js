const express = require('express');
const cors = require('cors');
require('dotenv').config();

const db = require('./db');
const authRoutes = require('./routes/authRoutes');
const bugRoutes = require('./routes/bugRoutes');
const { authenticate, requireProjectMember } = require('./middleware/auth');
const { changeBugState } = require('./services/lifecycleService');
const { findSimilarBugs, suggestSeverityAndCategory, analyzeErrorLog } = require('./services/smartAssistService');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

app.use('/api/auth', authRoutes);
app.use('/api/projects', bugRoutes);

// Search & Filter Bugs in Bangla/English (FR-34, FR-35)
app.get('/api/projects/:projectId/bugs', authenticate, requireProjectMember, async (req, res) => {
  const { q, status, severity, module } = req.query;
  let sql = `SELECT b.*, u1.name AS reporter_name, u2.name AS assignee_name
             FROM bugs b
             LEFT JOIN users u1 ON b.reporter_id = u1.id
             LEFT JOIN users u2 ON b.assignee_id = u2.id
             WHERE b.project_id = $1`;
  const params = [req.params.projectId];

  if (q) {
    params.push(`%${q}%`);
    sql += ` AND (b.title ILIKE $${params.length} OR b.description ILIKE $${params.length})`;
  }
  if (status) { params.push(status); sql += ` AND b.state = $${params.length}`; }
  if (severity) { params.push(severity); sql += ` AND b.severity = $${params.length}`; }
  if (module) { params.push(module); sql += ` AND b.module = $${params.length}`; }

  sql += ' ORDER BY b.created_at DESC';
  const { rows } = await db.query(sql, params);
  res.json(rows);
});

// Change Bug State (FR-14, FR-15, FR-16)
app.patch('/api/projects/:projectId/bugs/:bugId/state', authenticate, requireProjectMember, async (req, res) => {
  try {
    const updated = await changeBugState({
      bugId: req.params.bugId,
      newState: req.body.state,
      assigneeId: req.body.assignee_id,
      commitRef: req.body.commit_ref,
      user: req.user,
      userRole: req.projectRole
    });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// AI Smart Assistance Endpoints (FR-21, FR-22, FR-23)
app.post('/api/projects/:projectId/smart-assist', authenticate, requireProjectMember, async (req, res) => {
  const { title, description, errorLog } = req.body;
  const similar = await findSimilarBugs(req.params.projectId, title);
  const suggestion = suggestSeverityAndCategory(`${title} ${description}`);
  const logAnalysis = errorLog ? analyzeErrorLog(errorLog) : [];
  res.json({ similar, ...suggestion, logAnalysis });
});

// Module Bug Heatmap & Dashboard Counts (FR-37, FR-38)
app.get('/api/projects/:projectId/analytics', authenticate, requireProjectMember, async (req, res) => {
  const heatmap = await db.query(
    'SELECT module, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY module ORDER BY count DESC',
    [req.params.projectId]
  );
  const states = await db.query(
    'SELECT state, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY state',
    [req.params.projectId]
  );
  res.json({ heatmap: heatmap.rows, states: states.rows });
});

// Project Leaderboard (FR-29)
app.get('/api/projects/:projectId/leaderboard', authenticate, requireProjectMember, async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.points, u.level, u.streak_days
     FROM users u JOIN memberships m ON u.id = m.user_id
     WHERE m.project_id = $1 ORDER BY u.points DESC LIMIT 20`,
    [req.params.projectId]
  );
  res.json(rows);
});

// Public Verifiable Contributor Profile (FR-31, FR-32, FR-33, T-9)
app.get('/api/users/:userId/public-profile', async (req, res) => {
  const userRes = await db.query(
    'SELECT id, name, points, level, streak_days, profile_visibility FROM users WHERE id = $1',
    [req.params.userId]
  );
  if (!userRes.rows.length || userRes.rows[0].profile_visibility !== 'public') {
    return res.status(403).json({ error: 'This contributor profile is private (FR-32)' });
  }

  // Only include contributions from projects where public_display = TRUE (FR-33)
  const fixedBugs = await db.query(
    `SELECT b.id, b.title, b.category, b.severity, p.name AS project_name
     FROM bugs b JOIN projects p ON b.project_id = p.id
     WHERE b.assignee_id = $1 AND b.state = 'Closed' AND p.public_display = TRUE`,
    [req.params.userId]
  );
  const badges = await db.query('SELECT name, awarded_at FROM badges WHERE user_id = $1', [req.params.userId]);

  res.json({
    contributor: userRes.rows[0],
    badges: badges.rows,
    verifiedFixes: fixedBugs.rows
  });
});

if (require.main === module) {
  app.listen(process.env.PORT || 5000, () => console.log('Server running on port 5000'));
}
module.exports = app;