const db = require('../db');

async function awardPointsOnce(userId, bugId, points, reason) {
  if (!userId) return;
  // UNIQUE(user_id, bug_id, reason) prevents duplicate points on Reopen (T-8)
  const res = await db.query(
    `INSERT INTO point_records (user_id, bug_id, points, reason)
     VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, bug_id, reason) DO NOTHING RETURNING id`,
    [userId, bugId, points, reason]
  );

  if (res.rows.length > 0) {
    const userRes = await db.query(
      `UPDATE users
       SET points = points + $1,
           level = FLOOR((points + $1) / 100) + 1,
           streak_days = CASE WHEN last_activity_date = CURRENT_DATE - INTERVAL '1 day' THEN streak_days + 1
                              WHEN last_activity_date = CURRENT_DATE THEN streak_days
                              ELSE 1 END,
           last_activity_date = CURRENT_DATE
       WHERE id = $2 RETURNING points, streak_days`,
      [points, userId]
    );

    const { points: totalPts, streak_days } = userRes.rows[0];
    // FR-26 Badges
    if (totalPts >= 10) await db.query("INSERT INTO badges (user_id, name) VALUES ($1, 'First Catch') ON CONFLICT DO NOTHING", [userId]);
    if (totalPts >= 100) await db.query("INSERT INTO badges (user_id, name) VALUES ($1, 'Bug Hunter') ON CONFLICT DO NOTHING", [userId]);
    if (streak_days >= 7) await db.query("INSERT INTO badges (user_id, name) VALUES ($1, 'Streak Master') ON CONFLICT DO NOTHING", [userId]);
  }
}

async function evaluateGamification(bug, newState) {
  const proj = await db.query('SELECT gamification_enabled FROM projects WHERE id = $1', [bug.project_id]);
  if (!proj.rows[0]?.gamification_enabled) return; // FR-30

  // FR-24 & FR-25: Reporter gets 10 pts (+20 if Critical) once PM confirms bug (Assigned)
  if (newState === 'Assigned') {
    await awardPointsOnce(bug.reporter_id, bug.id, 10, 'VALID_BUG_REPORTED');
    if (bug.severity === 'Critical') {
      await awardPointsOnce(bug.reporter_id, bug.id, 20, 'CRITICAL_BUG_CONFIRMED');
    }
  }

  // FR-24: Developer gets 25 pts (+10 if within due date) when bug is Closed after verification
  if (newState === 'Closed' && bug.verified_by) {
    await awardPointsOnce(bug.assignee_id, bug.id, 25, 'VERIFIED_BUG_FIXED');
    if (bug.due_date && new Date() <= new Date(bug.due_date)) {
      await awardPointsOnce(bug.assignee_id, bug.id, 10, 'FIXED_ON_TIME');
    }
    await db.query("INSERT INTO badges (user_id, name) VALUES ($1, 'Squasher') ON CONFLICT DO NOTHING", [bug.assignee_id]);
  }
}

module.exports = { evaluateGamification };