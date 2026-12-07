const db = require('../db');

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(w => w.length > 2);
}

function jaccardSimilarity(tokensA, tokensB) {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (!setA.size || !setB.size) return 0;
  const intersection = [...setA].filter(x => setB.has(x)).length;
  return intersection / new Set([...setA, ...setB]).size;
}

// FR-21: Find up to 5 similar existing bugs while typing
async function findSimilarBugs(projectId, queryText) {
  try {
    const inputTokens = tokenize(queryText);
    if (inputTokens.length < 2) return [];
    const { rows } = await db.query(
      'SELECT id, project_bug_number, title, state, severity FROM bugs WHERE project_id = $1',
      [projectId]
    );
    return rows
      .map(b => ({ ...b, score: jaccardSimilarity(inputTokens, tokenize(b.title)) }))
      .filter(b => b.score >= 0.25)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  } catch {
    return []; // Section 11 Constraint: Never block bug submission
  }
}

// FR-22: Suggest Severity & Category in Bangla/English
function suggestSeverityAndCategory(text) {
  const lower = (text || '').toLowerCase();
  let severity = 'Medium';
  let category = 'General';

  if (/(crash|security|payment|data loss|500|ক্র্যাশ|পেমেন্ট|হ্যাক|ডাটা)/i.test(lower)) severity = 'Critical';
  else if (/(error|fail|broken|login|auth|লগইন|কাজ করছে না|এরর)/i.test(lower)) severity = 'High';
  else if (/(typo|color|align|css|ui|বানান|ডিজাইন)/i.test(lower)) severity = 'Low';

  if (/(ui|css|button|layout|screen|বাটন|ডিজাইন)/i.test(lower)) category = 'Frontend / UI';
  else if (/(api|server|500|database|sql|query|সার্ভার|ডাটাবেস)/i.test(lower)) category = 'Backend / DB';
  else if (/(login|token|password|auth|লগইন|পাসওয়ার্ড)/i.test(lower)) category = 'Security / Auth';

  return { suggestedSeverity: severity, suggestedCategory: category };
}

// FR-23: Probable causes from pasted error log
function analyzeErrorLog(logText) {
  const causes = [];
  if (/TypeError|Cannot read properties of undefined/i.test(logText)) {
    causes.push('Null or undefined variable accessed before data finished loading.');
  }
  if (/ECONNREFUSED|timeout|502|504/i.test(logText)) {
    causes.push('Backend API or PostgreSQL database service is unreachable or timed out.');
  }
  if (/401|403|jwt|unauthorized/i.test(logText)) {
    causes.push('Expired JWT session token or missing project role permission.');
  }
  return causes.length ? causes : ['General runtime exception — verify input payload and stack trace line numbers.'];
}

module.exports = { findSimilarBugs, suggestSeverityAndCategory, analyzeErrorLog };