import type { GraphQLRequest } from '@/api/graphql';

import type { DirectoryApi, DirectoryUnit } from './types';

const UNIT = `
  id name code address latitude longitude parentHeadquarters
  phoneNumbers { label number } emailAddresses { label address } placeholder
`;

// SESLogin's unit directory (`Query.unitDirectory`). See its api/README.md "Unit directory".
export function createDirectoryApi(request: GraphQLRequest): DirectoryApi {
  return {
    async units() {
      const data = await request<{ unitDirectory: DirectoryUnit[] }>(
        `query TallyUnitDirectory { unitDirectory { ${UNIT} } }`,
      );
      return data.unitDirectory;
    },
  };
}
