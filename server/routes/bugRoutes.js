const express = require('express');
const multer = require('multer');
const db = require('../db');
const { authenticate, requireProjectMember } = require('../middleware/auth');
const router = express.Router();

// Up to 5 files, max 10MB each (FR-9, NFR-13)
const upload = multer({
  dest: 'uploads/',
  limits: { fileSize: 10 * 1024 * 1024, files: 5 }
});

// Create Bug (FR-8, FR-10, FR-13, DR-4)
router.post('/:projectId/bugs', authenticate, requireProjectMember, upload.array('attachments', 5), async (req, res) => {
  const { title, description, steps_to_reproduce, expected_result, actual_result, module, category, severity, priority, environment_context } = req.body;
  if (!title || !description || !module || !severity) {
    return res.status(400).json({ error: 'Title, description, module, and severity are required (T-3)' });
  }

  const projectId = req.params.projectId;
  // Sequential ID per project (FR-13)
  const countRes = await db.query('SELECT COALESCE(MAX(project_bug_number), 0) + 1 AS next_num FROM bugs WHERE project_id = $1', [projectId]);
  const nextNum = countRes.rows[0].next_num;

  // DR-4: Missing steps marks bug as Needs Information
  const initialState = steps_to_reproduce && steps_to_reproduce.trim() !== '' ? 'Open' : 'Needs Information';

  const { rows } = await db.query(
    `INSERT INTO bugs (project_id, project_bug_number, title, description, steps_to_reproduce, expected_result, actual_result, module, category, severity, priority, state, reporter_id, environment_context)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
    [projectId, nextNum, title, description, steps_to_reproduce, expected_result, actual_result, module, category || 'General', severity, priority || 'Normal', initialState, req.user.id, environment_context ? JSON.parse(environment_context) : null]
  );

  const bug = rows[0];
  if (req.files?.length) {
    for (const file of req.files) {
      await db.query(
        'INSERT INTO attachments (bug_id, file_name, file_type, file_size, file_url) VALUES ($1,$2,$3,$4,$5)',
        [bug.id, file.originalname, file.mimetype, file.size, `/uploads/${file.filename}`]
      );
    }
  }

  res.status(201).json(bug);
});

module.exports = router;