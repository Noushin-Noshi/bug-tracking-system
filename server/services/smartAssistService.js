const db = require('../db');

const detectDuplicateBugs = async (projectId, title, description = '') => {
  const keywords = `${title} ${description}`
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 5);

  if (keywords.length === 0) return [];

  const { rows } = await db.query(
    `SELECT id, title, status FROM bugs WHERE project_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [projectId]
  );

  return rows.filter((bug) => {
    const existingText = bug.title.toLowerCase();
    const matches = keywords.filter((kw) => existingText.includes(kw));
    return matches.length >= Math.max(1, Math.floor(keywords.length / 2));
  });
};

module.exports = { detectDuplicateBugs, findSimilarBugs: detectDuplicateBugs };