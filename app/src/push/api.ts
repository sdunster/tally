import type { GraphQLRequest } from '@/api/graphql';

import type { PushRegistration } from './device';

// `registerPushDevice`: push the signed-in user's notifications to this device.
export async function registerPushDevice(request: GraphQLRequest, reg: PushRegistration): Promise<void> {
  await request<{ registerPushDevice: boolean }>(
    `mutation TallyRegisterPushDevice($input: RegisterPushDeviceInput!) {
      registerPushDevice(input: $input)
    }`,
    {
      input: {
        platform: reg.platform,
        token: reg.token,
        apnsEnvironment: reg.apnsEnvironment,
        appVersion: reg.appVersion,
      },
    },
  );
}

// `unregisterPushDevice`: stop pushing to this device.
export async function unregisterPushDevice(
  request: GraphQLRequest,
  reg: Pick<PushRegistration, 'platform' | 'token'>,
): Promise<void> {
  await request<{ unregisterPushDevice: boolean }>(
    `mutation TallyUnregisterPushDevice($platform: PushPlatform!, $token: String!) {
      unregisterPushDevice(platform: $platform, token: $token)
    }`,
    { platform: reg.platform, token: reg.token },
  );
}
