const db = require('../db');
const { evaluateGamification } = require('./gamificationService');

const TRANSITIONS = {
  'Open': ['Assigned'],
  'Assigned': ['In Progress'],
  'In Progress': ['Fixed'],
  'Fixed': ['Verified', 'Reopened'],
  'Verified': ['Closed', 'Reopened'],
  'Reopened': ['Assigned', 'In Progress'],
  'Needs Information': ['Open', 'Assigned']
};

async function changeBugState({ bugId, newState, assigneeId, commitRef, user, userRole }) {
  const { rows } = await db.query('SELECT * FROM bugs WHERE id = $1', [bugId]);
  if (!rows.length) throw new Error('Bug not found');
  const bug = rows[0];

  if (!TRANSITIONS[bug.state]?.includes(newState)) {
    throw new Error(`Invalid transition: ${bug.state} -> ${newState}`);
  }
  // FR-16 & T-5: Only Project Manager can close or assign
  if ((newState === 'Closed' || newState === 'Assigned') && userRole !== 'Project Manager') {
    throw new Error('Unauthorized role for this state change (FR-16)');
  }
  // DR-3: Verifier must be different from assignee
  if (newState === 'Verified' && bug.assignee_id === user.id) {
    throw new Error('Developer cannot verify their own fix (DR-3)');
  }
  if (newState === 'Closed' && !bug.verified_by) {
    throw new Error('Bug must be verified before closing (DR-3)');
  }

  const verifiedBy = newState === 'Verified' ? user.id : bug.verified_by;
  const finalAssignee = assigneeId || bug.assignee_id;

  const updated = await db.query(
    `UPDATE bugs SET state = $1, assignee_id = $2, verified_by = $3, commit_ref = COALESCE($4, commit_ref), updated_at = NOW()
     WHERE id = $5 RETURNING *`,
    [newState, finalAssignee, verifiedBy, commitRef, bugId]
  );

  // FR-18 & DR-5: Immutable Audit Trail
  await db.query(
    'INSERT INTO bug_history (bug_id, user_id, field_changed, old_value, new_value) VALUES ($1, $2, $3, $4, $5)',
    [bugId, user.id, 'state', bug.state, newState]
  );

  // Trigger Gamification rules when PM confirms (Assigned) or Closes (Closed)
  await evaluateGamification(updated.rows[0], newState);

  return updated.rows[0];
}

module.exports = { changeBugState };