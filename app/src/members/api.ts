import type { GraphQLRequest } from '@/api/graphql';

import type { JoinCode, Member, MembersApi, MembersData, UnitContact } from './types';

export function createMembersApi(request: GraphQLRequest): MembersApi {
  return {
    async viewerIsAdmin(locationId) {
      try {
        const data = await request<{ tallyLocation: { viewerIsAdmin: boolean } }>(
          'query TallyViewerIsAdmin($id: ID!) { tallyLocation(id: $id) { viewerIsAdmin } }',
          { id: locationId },
        );
        return data.tallyLocation.viewerIsAdmin;
      } catch {
        // An older server, or SESLogin, doesn't have it: not an admin as far as Tally can tell.
        return false;
      }
    },

    async requestCount(locationId) {
      try {
        const data = await request<{ tallyLocation: { joinRequests: { personId: string }[] } }>(
          'query TallyJoinRequestCount($id: ID!) { tallyLocation(id: $id) { joinRequests { personId } } }',
          { id: locationId },
        );
        return data.tallyLocation.joinRequests.length;
      } catch {
        return 0;
      }
    },

    async pickable(locationId) {
      const data = await request<{ tallyLocation: { members: Member[]; sharedContacts: UnitContact[] } }>(
        'query TallyPickable($id: ID!) { tallyLocation(id: $id) { members { personId name role } sharedContacts { id name } } }',
        { id: locationId },
      );
      return { members: data.tallyLocation.members, contacts: data.tallyLocation.sharedContacts };
    },

    async load(locationId) {
      const data = await request<{
        tallyLocation: {
          members: MembersData['members'];
          pendingInvites: MembersData['invites'];
          joinRequests: MembersData['requests'];
        };
      }>(
        `query TallyMembers($id: ID!) {
          tallyLocation(id: $id) {
            members { personId name role }
            pendingInvites { id email role createdAt expiresAt }
            joinRequests { personId name email createdAt }
          }
        }`,
        { id: locationId },
      );
      const { members, pendingInvites, joinRequests } = data.tallyLocation;
      return { members, invites: pendingInvites, requests: joinRequests };
    },

    async approve(locationId, personId) {
      await request(
        'mutation TallyApproveJoin($locationId: ID!, $personId: ID!) { approveJoinRequest(locationId: $locationId, personId: $personId) }',
        { locationId, personId },
      );
    },

    async decline(locationId, personId) {
      await request(
        'mutation TallyDeclineJoin($locationId: ID!, $personId: ID!) { declineJoinRequest(locationId: $locationId, personId: $personId) }',
        { locationId, personId },
      );
    },

    async setRole(locationId, personId, role) {
      await request(
        'mutation TallySetRole($locationId: ID!, $personId: ID!, $role: LocationRole!) { setLocationMemberRole(locationId: $locationId, personId: $personId, role: $role) }',
        { locationId, personId, role },
      );
    },

    async remove(locationId, personId) {
      await request(
        'mutation TallyRemoveMember($locationId: ID!, $personId: ID!) { removeLocationMember(locationId: $locationId, personId: $personId) }',
        { locationId, personId },
      );
    },

    async invite(locationId, email, role) {
      await request(
        'mutation TallyInvite($locationId: ID!, $email: String!, $role: LocationRole!) { inviteToLocation(locationId: $locationId, email: $email, role: $role) { id } }',
        { locationId, email, role },
      );
    },

    async revokeInvite(id) {
      await request('mutation TallyRevokeInvite($id: ID!) { revokeLocationInvite(id: $id) }', { id });
    },

    async createJoinCode(locationId) {
      const data = await request<{ createLocationJoinCode: JoinCode }>(
        'mutation TallyCreateJoinCode($locationId: ID!) { createLocationJoinCode(locationId: $locationId) { url expiresAt } }',
        { locationId },
      );
      return data.createLocationJoinCode;
    },
  };
}
