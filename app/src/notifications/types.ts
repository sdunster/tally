// Mirrors SESLogin's Notification GraphQL type. Timestamps are Unix seconds.

export type AppNotification = {
  id: string;
  // The app that produced it: "reservations", "oncall" or "equipment" so far, and more
  // later, so treat any other value as unknown.
  source: string;
  kind: string;
  title: string;
  body: string | null;
  locationId: string | null;
  // What the notification is about: "reservation", "on_call_role" or "equipment" so far.
  targetType: string | null;
  targetId: string | null;
  createdAt: number;
  readAt: number | null;
  read: boolean;
};

export type NotificationsPage = {
  notifications: AppNotification[];
  hasNextPage: boolean;
  // Pass as `after` to get the next page.
  endCursor: string | null;
};

export type NotificationsApi = {
  // Newest first.
  list(after: string | null): Promise<NotificationsPage>;
  // Capped at 100 by the server.
  unreadCount(): Promise<number>;
  // Both return the unread count after the change.
  markRead(ids: string[]): Promise<number>;
  markAllRead(): Promise<number>;
};
