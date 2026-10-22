import Constants from 'expo-constants';

import { authConfig } from '@/auth/config';

export type ApiConfig = {
  // SESLogin's GraphQL endpoint. Deployed sites serve it at /graphql; a local
  // `poem-local` serves it at the root (http://localhost:8000/).
  graphqlUrl: string;
};

const extra = (Constants.expoConfig?.extra ?? {}) as { api?: Partial<ApiConfig> };

export const apiConfig: ApiConfig = {
  graphqlUrl: process.env.EXPO_PUBLIC_GRAPHQL_URL ?? extra.api?.graphqlUrl ?? `${authConfig.issuer}/graphql`,
};
