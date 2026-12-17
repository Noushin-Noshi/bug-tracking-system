const express = require('express');
const multer = require('multer');
const path = require('path');
const db = require('../db');
const { authenticate, authorizeProjectRole } = require('../middleware/auth');
const { canTransition } = require('../services/lifecycleService');
const { awardBugSubmission, awardBugResolution } = require('../services/gamificationService');
const { detectDuplicateBugs } = require('../services/smartAssistService');
const { notifyUser } = require('../services/emailService');
const { generateAIFix } = require('../services/aiFixService');

const router = express.Router();

// File attachment configuration (FR-9)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname}`),
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB max

// 1. Submit a New Bug Report with AI Duplicate Check, Gamification & Notification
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

      // Notify Assignee via Gmail + In-App if assigned on creation
      if (assignee_id && assignee_id !== req.user.id) {
        const appUrl = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';
        await notifyUser({
          userId: assignee_id,
          subject: `New Bug Assigned (#${projectBugNumber}): ${title.trim()}`,
          heading: 'A new bug has been assigned to you',
          message: `<strong>${req.user.name || 'A team member'}</strong> reported and assigned bug <b>${title.trim()}</b> (Module: ${resolvedModule}, Severity: ${severity}) to you.`,
          actionUrl: `${appUrl}/?sharedBug=${newBug.id}`,
          actionText: 'View Bug',
        });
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

// 3. Transition Bug Status via State Machine + Timeline + Gmail Notification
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
      try {
        await db.query(
          `INSERT INTO bug_history (bug_id, changed_by, field_changed, old_value, new_value)
           VALUES ($1, $2, 'status', $3, $4)`,
          [bug.id, req.user.id, bug.status, newStatus]
        );
      } catch (histErr) {
        console.warn('History log skipped:', histErr.message);
      }

      // Award resolution points when Verified/Closed (FR-23)
      if ((newStatus === 'Verified' || newStatus === 'Closed') && nextAssignee) {
        try {
          await awardBugResolution(nextAssignee, bug.id, bug.severity);
        } catch (gamErr) {
          console.warn('Gamification resolution reward skipped:', gamErr.message);
        }
      }

      // Notify reporter & assignee via Gmail + In-App on every status update
      const appUrl = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';
      const recipients = [...new Set([bug.reporter_id, nextAssignee].filter((id) => id && id !== req.user.id))];
      for (const uid of recipients) {
        await notifyUser({
          userId: uid,
          subject: `Bug Updated (#${bug.project_bug_number}): ${bug.status} → ${newStatus}`,
          heading: `Bug status changed to ${newStatus}`,
          message: `<strong>${req.user.name || 'A team member'}</strong> updated bug <b>${bug.title}</b> (Module: ${bug.module || 'General'}) from <b>${bug.status}</b> to <b>${newStatus}</b>.`,
          actionUrl: `${appUrl}/?sharedBug=${bug.id}`,
          actionText: 'View Update',
        });
      }

      res.json(rows[0]);
    } catch (err) {
      console.error('BUG STATUS ERROR:', err.message);
      res.status(400).json({ error: err.message });
    }
  }
);

// 4. Add Comment to Bug (FR-18) + Notification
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

      // Notify reporter & assignee
      const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1', [req.params.bugId]);
      if (bugRes.rows.length) {
        const bug = bugRes.rows[0];
        const appUrl = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';
        const recipients = [...new Set([bug.reporter_id, bug.assignee_id].filter((id) => id && id !== req.user.id))];
        for (const uid of recipients) {
          await notifyUser({
            userId: uid,
            subject: `New Comment on Bug #${bug.project_bug_number}: ${bug.title}`,
            heading: 'New comment on your bug',
            message: `<strong>${req.user.name || 'A team member'}</strong> commented on <b>${bug.title}</b>:<br/>"${content.trim().slice(0, 200)}"`,
            actionUrl: `${appUrl}/?sharedBug=${bug.id}`,
            actionText: 'View Comment',
          });
        }
      }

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

// 6. Get Current User Notifications (In-App Bell)
router.get('/notifications', authenticate, async (req, res) => {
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

// 7. Mark Notification as Read
router.patch('/notifications/:id/read', authenticate, async (req, res) => {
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

// 8. Get Bug Activity Timeline (কে কখন কোন পার্ট ফিক্স করল)
router.get('/bugs/:bugId/timeline', authenticate, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT h.*, u.name AS actor_name, u.email AS actor_email
       FROM bug_history h
       LEFT JOIN users u ON COALESCE(h.changed_by, h.user_id) = u.id
       WHERE h.bug_id = $1
       ORDER BY h.changed_at DESC`,
      [req.params.bugId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 9. Open Bug Sharing — Public View (লগইন ছাড়াও শেয়ার করা বাগ দেখা যাবে)
router.get('/public/bugs/:bugId', async (req, res) => {
  try {
    const bugRes = await db.query(
      `SELECT b.*, u.name AS reporter_name, a.name AS assignee_name
       FROM bugs b
       LEFT JOIN users u ON b.reporter_id = u.id
       LEFT JOIN users a ON b.assignee_id = a.id
       WHERE b.id = $1`,
      [req.params.bugId]
    );
    if (!bugRes.rows.length) {
      return res.status(404).json({ error: 'Bug not found' });
    }
    const commentsRes = await db.query(
      `SELECT c.*, u.name AS author_name
       FROM comments c
       LEFT JOIN users u ON COALESCE(c.user_id, c.author_id) = u.id
       WHERE c.bug_id = $1
       ORDER BY c.created_at ASC`,
      [req.params.bugId]
    );
    res.json({
      bug: bugRes.rows[0],
      solutions: commentsRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 10. Open Bug Solution / Comment Post + Notify Reporter & Assignee
router.post('/public/bugs/:bugId/solutions', authenticate, async (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Solution text is required' });
  }
  try {
    const { rows } = await db.query(
      `INSERT INTO comments (bug_id, user_id, content)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [req.params.bugId, req.user.id, content.trim()]
    );

    // Log activity in timeline
    try {
      await db.query(
        `INSERT INTO bug_history (bug_id, changed_by, field_changed, old_value, new_value)
         VALUES ($1, $2, 'solution_posted', NULL, $3)`,
        [req.params.bugId, req.user.id, content.trim().slice(0, 120)]
      );
    } catch (_) {}

    // Notify bug reporter and assignee via Gmail + In-App
    const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1', [req.params.bugId]);
    if (bugRes.rows.length) {
      const bug = bugRes.rows[0];
      const appUrl = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';
      const recipients = [...new Set([bug.reporter_id, bug.assignee_id].filter((id) => id && id !== req.user.id))];
      for (const uid of recipients) {
        await notifyUser({
          userId: uid,
          subject: `New Solution on Bug #${bug.project_bug_number}: ${bug.title}`,
          heading: 'Someone posted a solution!',
          message: `<strong>${req.user.name || 'A developer'}</strong> posted a solution on <b>${bug.title}</b>:<br/>"${content.trim().slice(0, 200)}"`,
          actionUrl: `${appUrl}/?sharedBug=${bug.id}`,
          actionText: 'View Solution',
        });
      }
    }

    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 11. ✨ Fix with AI (Gemini) + Activity Log + Notification
router.post('/bugs/:bugId/ai-fix', authenticate, async (req, res) => {
  try {
    const bugRes = await db.query('SELECT * FROM bugs WHERE id = $1', [req.params.bugId]);
    if (!bugRes.rows.length) {
      return res.status(404).json({ error: 'Bug not found' });
    }
    const bug = bugRes.rows[0];
    const suggestion = await generateAIFix(bug);

    // Save AI suggestion as a comment & log activity
    try {
      await db.query(
        `INSERT INTO comments (bug_id, user_id, content)
         VALUES ($1, $2, $3)`,
        [bug.id, req.user.id, `🤖 AI Auto-Fix Suggestion:\n\n${suggestion}`]
      );
      await db.query(
        `INSERT INTO bug_history (bug_id, changed_by, field_changed, old_value, new_value)
         VALUES ($1, $2, 'ai_fix_generated', NULL, 'Gemini AI Fix generated')`,
        [bug.id, req.user.id]
      );
    } catch (_) {}

    // Notify reporter & assignee
    const appUrl = process.env.CLIENT_URL || 'https://bug-tracking-system-client.vercel.app';
    const recipients = [...new Set([bug.reporter_id, bug.assignee_id].filter(Boolean))];
    for (const uid of recipients) {
      await notifyUser({
        userId: uid,
        subject: `AI Fix Ready for Bug: ${bug.title}`,
        heading: 'AI Auto-Fix Suggestion Generated',
        message: `AI generated a suggested fix for <b>${bug.title}</b> (requested by ${req.user.name || 'a team member'}).`,
        actionUrl: `${appUrl}/?sharedBug=${bug.id}`,
        actionText: 'View AI Fix',
      });
    }

    res.json({ suggestion });
  } catch (err) {
    console.error('AI FIX ERROR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;