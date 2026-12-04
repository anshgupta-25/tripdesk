import { db } from '../connection';

export interface AuditEntry {
  actorId: number | null;
  action: string; // e.g. "booking.confirmed", "booking.rejected", "auth.login_failed"
  entity: string; // e.g. "booking", "trip", "user"
  entityId: number | null;
  details?: Record<string, unknown>;
}

export interface AuditRow {
  id: number;
  actor_id: number | null;
  actor_name: string | null;
  action: string;
  entity: string;
  entity_id: number | null;
  details_json: string | null;
  created_at: string;
}

export function writeAuditLog(entry: AuditEntry): void {
  db.prepare(
    `INSERT INTO audit_log (actor_id, action, entity, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(entry.actorId, entry.action, entry.entity, entry.entityId, JSON.stringify(entry.details ?? {}));
}

export function listAuditLog(limit = 200): AuditRow[] {
  return db
    .prepare(
      `SELECT a.*, u.name AS actor_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
       ORDER BY a.id DESC LIMIT ?`,
    )
    .all(limit) as AuditRow[];
}
