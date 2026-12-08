const db = require('../db');

const awardPoints = async (userId, points, reason = '') => {
  await db.query(
    `UPDATE users
     SET points = COALESCE(points, 0) + $1,
         level = GREATEST(1, FLOOR((COALESCE(points, 0) + $1) / 100) + 1)
     WHERE id = $2`,
    [points, userId]
  );
};

const awardBugSubmission = async (userId, bugId, severity = 'Medium') => {
  const pts = severity === 'Critical' ? 25 : severity === 'High' ? 15 : 10;
  await awardPoints(userId, pts, `Reported bug #${bugId}`);
};

const awardBugResolution = async (userId, bugId, severity = 'Medium') => {
  const pts = severity === 'Critical' ? 50 : severity === 'High' ? 30 : 20;
  await awardPoints(userId, pts, `Resolved bug #${bugId}`);
};

module.exports = { awardPoints, awardBugSubmission, awardBugResolution };