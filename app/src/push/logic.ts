import type { OpenableNotification } from '@/notifications/useOpenNotification';

// The notification a push from the API is about, from its data (see the API's
// `PushMessage::for_notification`), or null for anything else, such as Locate's own.
export function pushedNotification(data: unknown): OpenableNotification | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (typeof d.id !== 'string' || typeof d.source !== 'string') return null;
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    id: d.id,
    read: false,
    locationId: str(d.locationId),
    targetType: str(d.targetType),
    targetId: str(d.targetId),
  };
}
