import type { GraphQLRequest } from '@/api/graphql';

import type { AppNotification, NotificationsApi } from './types';

const NOTIFICATION = `
  id source kind title body locationId targetType targetId createdAt readAt read
`;

export const PAGE_SIZE = 50;

type Connection = {
  edges: { cursor: string; node: AppNotification }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

// SESLogin's notifications API (`myNotifications`, `markNotificationsRead`, …).
export function createNotificationsApi(request: GraphQLRequest): NotificationsApi {
  return {
    async list(after) {
      const data = await request<{ myNotifications: Connection }>(
        `query TallyNotifications($first: Int, $after: String) {
          myNotifications(first: $first, after: $after) {
            edges { cursor node { ${NOTIFICATION} } }
            pageInfo { hasNextPage endCursor }
          }
        }`,
        { first: PAGE_SIZE, after },
      );
      const { edges, pageInfo } = data.myNotifications;
      return {
        notifications: edges.map((e) => e.node),
        hasNextPage: pageInfo.hasNextPage,
        endCursor: pageInfo.endCursor,
      };
    },

    async unreadCount() {
      const data = await request<{ myUnreadNotificationCount: number }>(
        'query TallyUnreadNotificationCount { myUnreadNotificationCount }',
      );
      return data.myUnreadNotificationCount;
    },

    async markRead(ids) {
      const data = await request<{ markNotificationsRead: { unreadCount: number } }>(
        'mutation TallyMarkNotificationsRead($ids: [ID!]!) { markNotificationsRead(ids: $ids) { unreadCount } }',
        { ids },
      );
      return data.markNotificationsRead.unreadCount;
    },

    async markAllRead() {
      const data = await request<{ markAllNotificationsRead: { unreadCount: number } }>(
        'mutation TallyMarkAllNotificationsRead { markAllNotificationsRead { unreadCount } }',
      );
      return data.markAllNotificationsRead.unreadCount;
    },
  };
}
