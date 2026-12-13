import { authConfig } from '@/auth/config';
import { currentEnvironment } from '@/auth/environment';

export type ApiConfig = {
  // The API's GraphQL endpoint. Deployed sites serve it at /graphql; a local
  // `poem-local` serves it at the root (http://localhost:8000/).
  readonly graphqlUrl: string;
};

export const apiConfig: ApiConfig = {
  get graphqlUrl() {
    return process.env.EXPO_PUBLIC_GRAPHQL_URL ?? currentEnvironment().graphqlUrl ?? `${authConfig.issuer}/graphql`;
  },
};
