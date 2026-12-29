import type { GraphQLRequest } from '@/api/graphql';
import { ASSET_FIELDS, mapGraphQLError } from '@/uploads/api';

import type { PhotosApi } from './types';

export const PHOTO_FIELDS = `
  id locationId asset { ${ASSET_FIELDS} } takenAt sortTime createdAt createdBy expiresAt
`;

// The Photos API (`TallyLocation.photos`, `createPhoto`, `hidePhoto`). The file itself goes up through the uploads library first.
export function createPhotosApi(request: GraphQLRequest): PhotosApi {
  return {
    async stream(locationId, first, after) {
      const data = await request(
        `query TallyPhotos($locationId: ID!, $first: Int!, $after: String) {
          tallyLocation(id: $locationId) {
            photoUploadsRemainingToday
            photos(first: $first, after: $after) { nodes { ${PHOTO_FIELDS} } endCursor hasNextPage }
          }
        }`,
        { locationId, first, after: after ?? null },
      );
      const { photos, photoUploadsRemainingToday } = data.tallyLocation;
      return { ...photos, uploadsRemainingToday: photoUploadsRemainingToday };
    },

    async createPhoto(locationId, assetId) {
      try {
        const data = await request(
          `mutation TallyCreatePhoto($locationId: ID!, $assetId: ID!) {
            createPhoto(locationId: $locationId, assetId: $assetId) { ${PHOTO_FIELDS} }
          }`,
          { locationId, assetId },
        );
        return data.createPhoto;
      } catch (e) {
        // RATE_LIMITED's message ("This unit has added 100 photos today…") is for the member.
        throw mapGraphQLError(e);
      }
    },

    async hidePhoto(id) {
      const data = await request(`mutation TallyHidePhoto($id: ID!) { hidePhoto(id: $id) { ${PHOTO_FIELDS} } }`, {
        id,
      });
      return data.hidePhoto;
    },
  };
}
