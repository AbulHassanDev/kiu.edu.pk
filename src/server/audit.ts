import crypto from 'crypto';
import type { AuditEvent, DomainEventRecord, NotificationItem, RoleCode } from '../shared/types.ts';
import type { CampusDatabaseState } from './seedData.ts';

export function createId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function recordAuditEvent(
  state: CampusDatabaseState,
  input: {
    actorId: string;
    actorRole: RoleCode;
    action: string;
    resourceType: string;
    resourceId: string;
    reason: string;
    requestId: string;
    beforeSummary: string;
    afterSummary: string;
    aiAssisted?: boolean;
  }
): AuditEvent {
  const evt: AuditEvent = {
    id: createId('AUD'),
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    timestamp: new Date().toISOString(),
    reason: input.reason,
    requestId: input.requestId,
    beforeSummary: input.beforeSummary,
    afterSummary: input.afterSummary,
    ...(input.aiAssisted ? { aiAssisted: true } : {}),
  };
  // Append-only audit log
  state.auditEvents.unshift(evt);
  return evt;
}

export function emitDomainEvent(
  state: CampusDatabaseState,
  eventType: DomainEventRecord['eventType'],
  resourceId: string,
  consumersNotified: string[]
): DomainEventRecord {
  const record: DomainEventRecord = {
    id: createId('EVT'),
    eventType,
    resourceId,
    emittedAt: new Date().toISOString(),
    consumersNotified,
    status: 'Processed',
  };
  state.domainEvents.unshift(record);
  return record;
}

export function pushNotification(
  state: CampusDatabaseState,
  recipientId: string,
  title: string,
  message: string,
  channel: NotificationItem['channel'] = 'In-App'
): NotificationItem {
  const item: NotificationItem = {
    id: createId('NOT'),
    recipientId,
    channel,
    title,
    message,
    deliveryState: 'Delivered',
    createdAt: new Date().toISOString(),
  };
  state.notifications.unshift(item);
  return item;
}
