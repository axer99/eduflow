// Applies a roster.updated snapshot { subjectId, groupId, studentIds[] } to the local `rosters` table.
async function applyRoster(env, c) {
  const { subjectId, groupId, studentIds } = env.data;
  await c.query('DELETE FROM rosters WHERE subject_id = $1 AND group_id = $2', [subjectId, groupId]);
  for (const s of studentIds) {
    await c.query('INSERT INTO rosters (subject_id, group_id, student_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [subjectId, groupId, s]);
  }
}
const isEnrolled = async (db, subjectId, studentId) =>
  (await db.query('SELECT 1 FROM rosters WHERE subject_id = $1 AND student_id = $2 LIMIT 1', [subjectId, studentId])).rowCount > 0;
module.exports = { applyRoster, isEnrolled };
