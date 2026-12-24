async function recordAudit(dbOrClient, { actorId, role, action, entity, entityId = null, oldValue = null, newValue = null, ip = null }) {
  try {
    await dbOrClient.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, entity, entity_id, old_value, new_value, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        actorId,
        role,
        action,
        entity,
        entityId ? String(entityId) : null,
        oldValue ? JSON.stringify(oldValue) : null,
        newValue ? JSON.stringify(newValue) : null,
        ip,
      ]
    );
  } catch (err) {
    // If audit_logs table does not exist or error occurs, don't crash business tx unless required
    // (We also create audit_logs table where needed)
  }
}

module.exports = { recordAudit };
