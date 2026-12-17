const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const db = require('./db');
const { notifyUser } = require('./services/emailService');
const { generateAIFix } = require('./services/aiFixService');
require('dotenv').config();

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_bugtrack_key';
const CLIENT_URL = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';

app.use(cors());
app.use(express.json());

// ==================== AUTO-INITIALIZE DATABASE TABLES ====================
async function initDatabase() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        email VARCHAR(150) UNIQUE NOT NULL,
        password_hash TEXT,
        points INT DEFAULT 50,
        level INT DEFAULT 1
      );
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id SERIAL PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        description TEXT DEFAULT '',
        created_by INT
      );
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS project_members (
        id SERIAL PRIMARY KEY,
        project_id INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(50) NOT NULL DEFAULT 'Developer',
        UNIQUE(project_id, user_id)
      );
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS bugs (
        id SERIAL PRIMARY KEY,
        project_id INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        project_bug_number INT NOT NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        steps_to_reproduce TEXT,
        expected_result TEXT,
        actual_result TEXT,
        module VARCHAR(100) DEFAULT 'Auth',
        severity VARCHAR(50) DEFAULT 'Medium',
        priority VARCHAR(50) DEFAULT 'Normal',
        state VARCHAR(50) DEFAULT 'Open',
        reporter_id INT,
        assignee_id INT,
        environment_context JSONB,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // Activity Timeline table (কে কখন কোন পার্ট ফিক্স করল)
    await db.query(`
      CREATE TABLE IF NOT EXISTS bug_history (
        id SERIAL PRIMARY KEY,
        bug_id INT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
        user_id INT REFERENCES users(id) ON DELETE SET NULL,
        field_changed VARCHAR(80),
        old_value TEXT,
        new_value TEXT,
        changed_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // Open Bug Solutions / Comments table
    await db.query(`
      CREATE TABLE IF NOT EXISTS comments (
        id SERIAL PRIMARY KEY,
        bug_id INT NOT NULL REFERENCES bugs(id) ON DELETE CASCADE,
        author_id INT REFERENCES users(id) ON DELETE SET NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // In-App Notifications table
    await db.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL,
        is_read BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    // Ensure missing columns exist if tables were created earlier
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS points INT DEFAULT 50;`);
    await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS level INT DEFAULT 1;`);
    await db.query(`ALTER TABLE projects ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';`);
    await db.query(`ALTER TABLE bugs ADD COLUMN IF NOT EXISTS environment_context JSONB;`);

    console.log('✅ Database tables verified & ready!');
  } catch (err) {
    console.error('Database init warning:', err.message);
  }
}

initDatabase();

// ==================== AUTH MIDDLEWARE ====================
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access denied. No token provided.' });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
};

// Helper to get user name safely
async function getUserName(userId) {
  try {
    const r = await db.query('SELECT name FROM users WHERE id = $1', [userId]);
    return r.rows[0]?.name || 'A team member';
  } catch {
    return 'A team member';
  }
}

// ==================== 1. AUTH ROUTES ====================
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    const hashed = await bcrypt.hash(password, 10);
    const result = await db.query(
      'INSERT INTO users (name, email, password_hash, points, level) VALUES ($1, $2, $3, 50, 1) RETURNING id, name, email, points, level',
      [name, email, hashed]
    );
    const user = result.rows[0];
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: err.message || 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }
    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash || user.password);
    if (!valid) {
      return res.status(400).json({ error: 'Invalid email or password' });
    }
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, points: user.points || 0, level: user.level || 1 }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: err.message || 'Login failed' });
  }
});

// ==================== 2. PROJECTS & TEAM ROUTES ====================
app.get('/api/auth/projects', authMiddleware, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT p.*, pm.role 
       FROM projects p 
       JOIN project_members pm ON p.id = pm.project_id 
       WHERE pm.user_id = $1 
       ORDER BY p.id ASC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Get projects error:', err);
    res.status(500).json({ error: err.message || 'Failed to load projects' });
  }
});

app.post('/api/auth/projects', authMiddleware, async (req, res) => {
  try {
    const { name, description } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Project name is required' });
    }

    let projRes;
    try {
      projRes = await db.query(
        'INSERT INTO projects (name, description, created_by) VALUES ($1, $2, $3) RETURNING *',
        [name.trim(), description || '', req.user.id]
      );
    } catch {
      projRes = await db.query(
        'INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING *',
        [name.trim(), description || '']
      );
    }

    const project = projRes.rows[0];
    await db.query(
      `INSERT INTO project_members (project_id, user_id, role) 
       VALUES ($1, $2, $3) 
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [project.id, req.user.id, 'Project Manager']
    );
    res.json({ ...project, role: 'Project Manager' });
  } catch (err) {
    console.error('Create project error:', err);
    res.status(500).json({ error: err.message || 'Failed to create project' });
  }
});

// Invite member + Gmail & In-App Notification
app.post('/api/auth/projects/:projectId/invite', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;
    const { email, role } = req.body;

    const userRes = await db.query('SELECT id, name, email FROM users WHERE email = $1', [email]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'No user found with this email. Ask them to register first.' });
    }
    const targetUser = userRes.rows[0];

    await db.query(
      `INSERT INTO project_members (project_id, user_id, role) 
       VALUES ($1, $2, $3) 
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [projectId, targetUser.id, role]
    );

    const projRes = await db.query('SELECT name FROM projects WHERE id = $1', [projectId]);
    const projectName = projRes.rows[0]?.name || 'a workspace';
    const inviterName = await getUserName(req.user.id);

    // Send In-App + Gmail Notification
    await notifyUser({
      userId: targetUser.id,
      email: targetUser.email,
      subject: `Workspace Invitation: ${projectName} (BugTrack BD)`,
      heading: `You have been invited to ${projectName}!`,
      message: `<strong>${inviterName}</strong> invited you to join <b>${projectName}</b> as a <b>${role}</b>. Open BugTrack BD to start collaborating and tracking bugs.`,
      actionUrl: CLIENT_URL,
      actionText: 'Open Workspace',
    });

    res.json({ message: `Invited successfully as ${role} and notification sent!` });
  } catch (err) {
    console.error('Invite error:', err);
    res.status(500).json({ error: err.message || 'Failed to invite member' });
  }
});

// ==================== 3. AI SMART ASSIST ====================
app.post('/api/projects/:projectId/smart-assist', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;
    const { title = '' } = req.body;
    const lower = title.toLowerCase();
    let suggestedSeverity = 'Medium';

    if (lower.includes('crash') || lower.includes('login') || lower.includes('payment') || lower.includes('down') || lower.includes('লগইন')) {
      suggestedSeverity = 'Critical';
    } else if (lower.includes('error') || lower.includes('fail') || lower.includes('not working') || lower.includes('কাজ করছে না')) {
      suggestedSeverity = 'High';
    }

    const firstWord = title.trim().split(' ')[0];
    const similarRes = firstWord
      ? await db.query(
          'SELECT id, project_bug_number, title FROM bugs WHERE project_id = $1 AND title ILIKE $2 LIMIT 3',
          [projectId, `%${firstWord}%`]
        )
      : { rows: [] };

    res.json({ suggestedSeverity, similar: similarRes.rows });
  } catch (err) {
    console.error('Smart assist error:', err);
    res.json({ suggestedSeverity: 'Medium', similar: [] });
  }
});

// ==================== 4. BUGS CRUD & STATE MACHINE ====================
app.get('/api/projects/:projectId/bugs', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;
    const { q = '' } = req.query;
    const result = await db.query(
      `SELECT b.*, u.name AS reporter_name, a.name AS assignee_name
       FROM bugs b
       LEFT JOIN users u ON b.reporter_id = u.id
       LEFT JOIN users a ON b.assignee_id = a.id
       WHERE b.project_id = $1 AND (b.title ILIKE $2 OR COALESCE(b.description, '') ILIKE $2 OR COALESCE(b.module, '') ILIKE $2)
       ORDER BY b.id DESC`,
      [projectId, `%${q}%`]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Fetch bugs error:', err);
    res.status(500).json({ error: err.message || 'Failed to load bugs' });
  }
});

app.post('/api/projects/:projectId/bugs', authMiddleware, upload.none(), async (req, res) => {
  try {
    const { projectId } = req.params;
    const {
      title, description, steps_to_reproduce, expected_result,
      actual_result, module, severity, priority, environment_context
    } = req.body;

    const countRes = await db.query(
      'SELECT COALESCE(MAX(project_bug_number), 0) + 1 AS next_num FROM bugs WHERE project_id = $1',
      [projectId]
    );
    const nextBugNum = countRes.rows[0].next_num;

    let parsedEnv = null;
    if (environment_context) {
      try {
        parsedEnv = typeof environment_context === 'string' ? JSON.parse(environment_context) : environment_context;
      } catch {
        parsedEnv = null;
      }
    }

    const result = await db.query(
      `INSERT INTO bugs (
        project_id, project_bug_number, title, description, steps_to_reproduce,
        expected_result, actual_result, module, severity, priority, state, reporter_id, environment_context
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [
        projectId, nextBugNum, title, description || title, steps_to_reproduce || '',
        expected_result || '', actual_result || '', module || 'Auth',
        severity || 'Medium', priority || 'Normal', 'Open', req.user.id,
        parsedEnv ? JSON.stringify(parsedEnv) : null
      ]
    );

    const newBug = result.rows[0];

    // Log creation in Activity Timeline
    try {
      await db.query(
        `INSERT INTO bug_history (bug_id, user_id, field_changed, old_value, new_value)
         VALUES ($1, $2, 'created', NULL, $3)`,
        [newBug.id, req.user.id, `Reported bug in module "${newBug.module}"`]
      );
    } catch (_) {}

    await db.query(
      'UPDATE users SET points = COALESCE(points, 0) + 15, level = GREATEST(1, (COALESCE(points, 0) + 15) / 100 + 1) WHERE id = $1',
      [req.user.id]
    );

    res.json(newBug);
  } catch (err) {
    console.error('Create bug error:', err);
    res.status(500).json({ error: err.message || 'Failed to create bug' });
  }
});

app.patch('/api/projects/:projectId/bugs/:bugId/state', authMiddleware, async (req, res) => {
  try {
    const { projectId, bugId } = req.params;
    const { state, assignee_id } = req.body;

    const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1 AND project_id = $2', [bugId, projectId]);
    if (bugRes.rows.length === 0) return res.status(404).json({ error: 'Bug not found' });
    const bug = bugRes.rows[0];

    const memberRes = await db.query('SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, req.user.id]);
    const userRole = memberRes.rows[0]?.role || 'Member';

    if (state === 'Verified' && bug.assignee_id === req.user.id) {
      return res.status(403).json({ error: 'DR-3 Separation of Duties: The developer who fixed this bug cannot verify it!' });
    }

    if (state === 'Closed' && userRole !== 'Project Manager') {
      return res.status(403).json({ error: 'FR-16 Access Denied: Only a Project Manager can close verified bugs!' });
    }

    const updatedAssignee = state === 'Assigned' ? (assignee_id || req.user.id) : bug.assignee_id;
    const updateRes = await db.query(
      'UPDATE bugs SET state = $1, assignee_id = $2 WHERE id = $3 RETURNING *',
      [state, updatedAssignee, bugId]
    );

    // Log status change in Activity Timeline
    try {
      await db.query(
        `INSERT INTO bug_history (bug_id, user_id, field_changed, old_value, new_value)
         VALUES ($1, $2, 'state', $3, $4)`,
        [bugId, req.user.id, bug.state, `${state} (Module: ${bug.module || 'General'})`]
      );
    } catch (_) {}

    if (state === 'Fixed' || state === 'Verified' || state === 'Closed') {
      const xpGain = state === 'Closed' ? 30 : 20;
      await db.query(
        'UPDATE users SET points = COALESCE(points, 0) + $1, level = GREATEST(1, (COALESCE(points, 0) + $1) / 100 + 1) WHERE id = $2',
        [xpGain, req.user.id]
      );
    }

    // Send Gmail + In-App Notification to reporter & assignee
    const actorName = await getUserName(req.user.id);
    const recipients = [...new Set([bug.reporter_id, updatedAssignee].filter((id) => id && id !== req.user.id))];
    for (const uid of recipients) {
      await notifyUser({
        userId: uid,
        subject: `Bug Updated (#${bug.project_bug_number}): ${bug.state} → ${state}`,
        heading: `Bug status changed to ${state}`,
        message: `<strong>${actorName}</strong> updated bug <b>${bug.title}</b> (Module: ${bug.module || 'General'}) from <b>${bug.state}</b> to <b>${state}</b>.`,
        actionUrl: `${CLIENT_URL}/?sharedBug=${bug.id}`,
        actionText: 'View Bug Update',
      });
    }

    res.json(updateRes.rows[0]);
  } catch (err) {
    console.error('State transition error:', err);
    res.status(500).json({ error: err.message || 'Failed to update bug state' });
  }
});

// ==================== 5. LEADERBOARD & ANALYTICS ====================
app.get('/api/projects/:projectId/leaderboard', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;
    const result = await db.query(
      `SELECT u.id, u.name, COALESCE(u.points, 0) AS points, COALESCE(u.level, 1) AS level, pm.role 
       FROM users u 
       JOIN project_members pm ON u.id = pm.user_id 
       WHERE pm.project_id = $1 
       ORDER BY points DESC`,
      [projectId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Leaderboard error:', err);
    res.status(500).json({ error: err.message || 'Failed to load leaderboard' });
  }
});

app.get('/api/projects/:projectId/analytics', authMiddleware, async (req, res) => {
  try {
    const { projectId } = req.params;
    const heatmapRes = await db.query(
      'SELECT module, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY module ORDER BY count DESC',
      [projectId]
    );
    const statesRes = await db.query(
      'SELECT state, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY state',
      [projectId]
    );
    res.json({ heatmap: heatmapRes.rows, states: statesRes.rows });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: err.message || 'Failed to load analytics' });
  }
});

// ==================== 6. NOTIFICATIONS (IN-APP BELL) ====================
app.get('/api/notifications', authMiddleware, async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30',
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    await db.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 7. ACTIVITY TIMELINE ====================
app.get('/api/bugs/:bugId/timeline', authMiddleware, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT h.*, u.name AS actor_name, u.email AS actor_email
       FROM bug_history h
       LEFT JOIN users u ON h.user_id = u.id
       WHERE h.bug_id = $1
       ORDER BY h.changed_at DESC`,
      [req.params.bugId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 8. OPEN BUG SHARING & SOLUTIONS ====================
app.get('/api/public/bugs/:bugId', async (req, res) => {
  try {
    const bugRes = await db.query(
      `SELECT b.*, u.name AS reporter_name, a.name AS assignee_name
       FROM bugs b
       LEFT JOIN users u ON b.reporter_id = u.id
       LEFT JOIN users a ON b.assignee_id = a.id
       WHERE b.id = $1`,
      [req.params.bugId]
    );
    if (!bugRes.rows.length) return res.status(404).json({ error: 'Bug not found' });

    const commentsRes = await db.query(
      `SELECT c.*, u.name AS author_name
       FROM comments c
       LEFT JOIN users u ON c.author_id = u.id
       WHERE c.bug_id = $1
       ORDER BY c.created_at ASC`,
      [req.params.bugId]
    );

    res.json({ bug: bugRes.rows[0], solutions: commentsRes.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/public/bugs/:bugId/solutions', authMiddleware, async (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Solution content is required' });
  }
  try {
    const { rows } = await db.query(
      `INSERT INTO comments (bug_id, author_id, content)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.params.bugId, req.user.id, content.trim()]
    );

    const actorName = await getUserName(req.user.id);
    try {
      await db.query(
        `INSERT INTO bug_history (bug_id, user_id, field_changed, old_value, new_value)
         VALUES ($1, $2, 'solution_posted', NULL, $3)`,
        [req.params.bugId, req.user.id, content.trim().slice(0, 120)]
      );
    } catch (_) {}

    const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1', [req.params.bugId]);
    if (bugRes.rows.length) {
      const bug = bugRes.rows[0];
      const recipients = [...new Set([bug.reporter_id, bug.assignee_id].filter((id) => id && id !== req.user.id))];
      for (const uid of recipients) {
        await notifyUser({
          userId: uid,
          subject: `New Solution on Bug #${bug.project_bug_number}: ${bug.title}`,
          heading: 'Someone posted a solution!',
          message: `<strong>${actorName}</strong> posted a solution on <b>${bug.title}</b>:<br/>"${content.trim().slice(0, 200)}"`,
          actionUrl: `${CLIENT_URL}/?sharedBug=${bug.id}`,
          actionText: 'View Solution',
        });
      }
    }

    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== 9. ✨ AI AUTO-FIX (GEMINI) ====================
app.post('/api/bugs/:bugId/ai-fix', authMiddleware, async (req, res) => {
  try {
    const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1', [req.params.bugId]);
    if (!bugRes.rows.length) return res.status(404).json({ error: 'Bug not found' });
    const bug = bugRes.rows[0];

    const suggestion = await generateAIFix(bug);
    const actorName = await getUserName(req.user.id);

    try {
      await db.query(
        `INSERT INTO comments (bug_id, author_id, content) VALUES ($1, $2, $3)`,
        [bug.id, req.user.id, `🤖 AI Auto-Fix Suggestion:\n\n${suggestion}`]
      );
      await db.query(
        `INSERT INTO bug_history (bug_id, user_id, field_changed, old_value, new_value)
         VALUES ($1, $2, 'ai_fix_generated', NULL, 'Gemini AI Fix generated')`,
        [bug.id, req.user.id]
      );
    } catch (_) {}

    const recipients = [...new Set([bug.reporter_id, bug.assignee_id].filter(Boolean))];
    for (const uid of recipients) {
      await notifyUser({
        userId: uid,
        subject: `AI Fix Ready for Bug: ${bug.title}`,
        heading: 'AI Auto-Fix Suggestion Generated',
        message: `<strong>${actorName}</strong> generated an AI fix suggestion for <b>${bug.title}</b>.`,
        actionUrl: `${CLIENT_URL}/?sharedBug=${bug.id}`,
        actionText: 'View AI Fix',
      });
    }

    res.json({ suggestion });
  } catch (err) {
    console.error('AI FIX ERROR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`BugTrack BD Server running on port ${PORT}`);
});