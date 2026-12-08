const express = require('express');
const multer = require('multer');
const path = require('path');
const db = require('../db');
const { authenticate, authorizeProjectRole } = require('../middleware/auth');
const { canTransition } = require('../services/lifecycleService');
const { awardBugSubmission, awardBugResolution } = require('../services/gamificationService');
const { detectDuplicateBugs } = require('../services/smartAssistService');

const router = express.Router();

// File attachment configuration (FR-9)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB max

// 1. Submit a New Bug Report with AI Duplicate Check & Gamification (FR-8, FR-10, FR-23, FR-27)
router.post(
  '/projects/:projectId/bugs',
  authenticate,
  authorizeProjectRole(['Project Manager', 'Developer', 'Tester', 'Admin']),
  upload.array('attachments', 5),
  async (req, res) => {
    const {
      title,
      description = '',
      steps_to_reproduce = '',
      expected_behavior = '',
      actual_behavior = '',
      severity = 'Medium',
      priority = 'Medium',
      module: bugModule,
      module_tag = 'General',
      assignee_id = null,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: 'Bug title is required (FR-8)' });
    }

    const resolvedModule = bugModule || module_tag || 'General';

    try {
      // Smart-Assist: Duplicate Detection (FR-27)
      let duplicates = [];
      try {
        duplicates = await detectDuplicateBugs(req.params.projectId, title, description);
      } catch (aiErr) {
        console.warn('Smart-Assist duplicate check skipped:', aiErr.message);
      }

      // Generate sequential project_bug_number per project
      const numRes = await db.query(
        'SELECT COALESCE(MAX(project_bug_number), 0) + 1 AS next_num FROM bugs WHERE project_id = $1',
        [req.params.projectId]
      );
      const projectBugNumber = numRes.rows[0].next_num;

      const { rows } = await db.query(
        `INSERT INTO bugs (
          project_id, project_bug_number, reporter_id, assignee_id, title, description,
          steps_to_reproduce, expected_behavior, actual_behavior,
          severity, priority, module, module_tag, status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'New')
        RETURNING *`,
        [
          req.params.projectId,
          projectBugNumber,
          req.user.id,
          assignee_id || null,
          title.trim(),
          description,
          steps_to_reproduce,
          expected_behavior,
          actual_behavior,
          severity,
          priority,
          resolvedModule,
          resolvedModule,
        ]
      );

      const newBug = rows[0];

      // Save attachments if uploaded (FR-9)
      if (req.files && req.files.length > 0) {
        for (const file of req.files) {
          await db.query(
            `INSERT INTO attachments (bug_id, uploaded_by, file_name, file_path, mime_type)
             VALUES ($1, $2, $3, $4, $5)`,
            [newBug.id, req.user.id, file.originalname, `/uploads/${file.filename}`, file.mimetype]
          );
        }
      }

      // Gamification: Award points for reporting valid bug (FR-23)
      try {
        await awardBugSubmission(req.user.id, newBug.id, severity);
      } catch (gamErr) {
        console.warn('Gamification submission reward skipped:', gamErr.message);
      }

      // Audit Log (FR-15)
      try {
        await db.query(
          `INSERT INTO bug_history (bug_id, changed_by, field_changed, old_value, new_value)
           VALUES ($1, $2, 'status', NULL, 'New')`,
          [newBug.id, req.user.id]
        );
      } catch (histErr) {
        console.warn('History log skipped:', histErr.message);
      }

      res.status(201).json({
        ...newBug,
        possible_duplicates: duplicates,
      });
    } catch (err) {
      console.error('BUG CREATE ERROR:', err.message);
      res.status(400).json({ error: err.message });
    }
  }
);

// 2. List & Filter Bugs in a Project (FR-16, FR-17)
router.get(
  '/projects/:projectId/bugs',
  authenticate,
  authorizeProjectRole(['Project Manager', 'Developer', 'Tester', 'Viewer', 'Admin']),
  async (req, res) => {
    const { status, severity, priority, search, q, module: bugModule } = req.query;
    const searchTerm = search || q;
    let query = `
      SELECT b.*, u.name AS reporter_name, a.name AS assignee_name
      FROM bugs b
      LEFT JOIN users u ON b.reporter_id = u.id
      LEFT JOIN users a ON b.assignee_id = a.id
      WHERE b.project_id = $1
    `;
    const params = [req.params.projectId];

    if (status) {
      params.push(status);
      query += ` AND b.status = $${params.length}`;
    }
    if (severity) {
      params.push(severity);
      query += ` AND b.severity = $${params.length}`;
    }
    if (priority) {
      params.push(priority);
      query += ` AND b.priority = $${params.length}`;
    }
    if (bugModule) {
      params.push(bugModule);
      query += ` AND b.module = $${params.length}`;
    }
    if (searchTerm) {
      params.push(`%${searchTerm}%`);
      query += ` AND (b.title ILIKE $${params.length} OR b.description ILIKE $${params.length})`;
    }

    query += ' ORDER BY b.created_at DESC';

    try {
      const { rows } = await db.query(query, params);
      res.json(rows);
    } catch (err) {
      console.error('BUG LIST ERROR:', err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// 3. Transition Bug Status via State Machine (FR-11, FR-12, FR-13, FR-14, FR-23)
router.patch(
  '/projects/:projectId/bugs/:bugId/status',
  authenticate,
  authorizeProjectRole(['Project Manager', 'Developer', 'Tester', 'Admin']),
  async (req, res) => {
    const { newStatus, assignee_id } = req.body;
    if (!newStatus) {
      return res.status(400).json({ error: 'newStatus is required' });
    }

    try {
      const bugRes = await db.query(
        'SELECT * FROM bugs WHERE id = $1 AND project_id = $2',
        [req.params.bugId, req.params.projectId]
      );
      if (!bugRes.rows.length) {
        return res.status(404).json({ error: 'Bug not found' });
      }

      const bug = bugRes.rows[0];
      const check = canTransition(bug.status, newStatus, req.projectRole);
      if (!check.allowed) {
        return res.status(403).json({ error: check.reason });
      }

      const nextAssignee = assignee_id !== undefined ? assignee_id : bug.assignee_id;
      const { rows } = await db.query(
        `UPDATE bugs
         SET status = $1, assignee_id = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [newStatus, nextAssignee, bug.id]
      );

      // Record in audit trail (FR-15)
      await db.query(
        `INSERT INTO bug_history (bug_id, changed_by, field_changed, old_value, new_value)
         VALUES ($1, $2, 'status', $3, $4)`,
        [bug.id, req.user.id, bug.status, newStatus]
      );

      // Award resolution points when Verified/Closed (FR-23)
      if ((newStatus === 'Verified' || newStatus === 'Closed') && bug.assignee_id) {
        try {
          await awardBugResolution(bug.assignee_id, bug.id, bug.severity);
        } catch (gamErr) {
          console.warn('Gamification resolution reward skipped:', gamErr.message);
        }
      }

      res.json(rows[0]);
    } catch (err) {
      console.error('BUG STATUS ERROR:', err.message);
      res.status(400).json({ error: err.message });
    }
  }
);

// 4. Add Comment to Bug (FR-18)
router.post(
  '/projects/:projectId/bugs/:bugId/comments',
  authenticate,
  authorizeProjectRole(['Project Manager', 'Developer', 'Tester', 'Admin']),
  async (req, res) => {
    const { content } = req.body;
    if (!content || !content.trim()) {
      return res.status(400).json({ error: 'Comment content is required' });
    }

    try {
      const { rows } = await db.query(
        `INSERT INTO comments (bug_id, user_id, content)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [req.params.bugId, req.user.id, content.trim()]
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      console.error('COMMENT ERROR:', err.message);
      res.status(400).json({ error: err.message });
    }
  }
);

// 5. Project Analytics & Leaderboard (FR-19, FR-20, FR-24)
router.get(
  '/projects/:projectId/analytics',
  authenticate,
  authorizeProjectRole(['Project Manager', 'Developer', 'Tester', 'Viewer', 'Admin']),
  async (req, res) => {
    try {
      const statusCounts = await db.query(
        `SELECT status, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY status`,
        [req.params.projectId]
      );
      const severityCounts = await db.query(
        `SELECT severity, COUNT(*)::int AS count FROM bugs WHERE project_id = $1 GROUP BY severity`,
        [req.params.projectId]
      );
      const leaderboard = await db.query(
        `SELECT u.id, u.name, u.points, u.level, m.role
         FROM memberships m
         JOIN users u ON m.user_id = u.id
         WHERE m.project_id = $1
         ORDER BY u.points DESC
         LIMIT 10`,
        [req.params.projectId]
      );

      res.json({
        byStatus: statusCounts.rows,
        bySeverity: severityCounts.rows,
        leaderboard: leaderboard.rows,
      });
    } catch (err) {
      console.error('ANALYTICS ERROR:', err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

module.exports = router;