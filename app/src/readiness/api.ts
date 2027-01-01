import { createGraphQLRequest, type GraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockReadinessApi } from '@/mocks/readiness';
import { createUploadsApi, mapGraphQLError } from '@/uploads/api';
import { DEFAULT_RETRY_DELAYS_MS, withRetries } from '@/uploads/upload';
import { useMemo } from 'react';

import { submission } from './draft';
import type { ReadinessApi } from './types';

export function createReadinessApi(request: GraphQLRequest): ReadinessApi {
  const uploads = createUploadsApi(request);
  return {
    async classes() {
      const viewer = await request('query TallyReadinessInstance { tallyViewer { instance { id } } }');
      const instanceId = viewer.tallyViewer.instance?.id;
      if (!instanceId) return [];
      const data = await request(
        'query TallyReadinessClasses($instanceId: ID!) { readinessClasses(instanceId: $instanceId) { id name description } }',
        { instanceId },
      );
      return data.readinessClasses;
    },

    async readinessClass(id) {
      const data = await request(
        `query TallyReadinessClass($id: ID!) {
          readinessClass(id: $id) { id instanceId name description checks { id name description stepCount } }
        }`,
        { id },
      );
      return data.readinessClass;
    },

    async check(id) {
      const data = await request(
        `query TallyReadinessCheck($id: ID!) {
          readinessCheck(id: $id) {
            id name version
            steps {
              id title body reportProblem question { kind prompt required }
              media { id isVideo fileName width height imageUrl(variant: DISPLAY) fullUrl: imageUrl(variant: FULL) videoUrl }
            }
          }
        }`,
        { id },
      );
      return data.readinessCheck;
    },

    async upload(instanceId, media, onProgress) {
      const { contentType, byteSize, filename, width, height } = media;
      const size = width > 0 && height > 0 ? { width, height } : {};
      const created = await request(
        `mutation TallyCreateReadinessUpload($input: CreateReadinessUploadInput!) {
          createReadinessUpload(input: $input) { asset { id } uploadUrl fields { name value } }
        }`,
        { input: { instanceId, library: false, contentType, byteSize, filename, ...size } },
      ).catch((e: unknown) => {
        throw mapGraphQLError(e);
      });
      const upload = created.createReadinessUpload;
      const file = { uri: media.uri, name: filename, type: contentType };
      await withRetries(() => uploads.postUpload(upload, file, { onProgress }), DEFAULT_RETRY_DELAYS_MS);
      await withRetries(() => uploads.completeAssetUpload(upload.asset.id), DEFAULT_RETRY_DELAYS_MS);
      return upload.asset.id;
    },

    async submit(draft) {
      await request(
        'mutation TallySubmitReadinessCheck($input: SubmitReadinessCheckInput!) { submitReadinessCheck(input: $input) { id } }',
        { input: submission(draft) },
      );
    },
  };
}

export function useReadinessApi(): ReadinessApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockReadinessApi : createReadinessApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}
