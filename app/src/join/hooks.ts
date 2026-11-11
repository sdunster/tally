import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { createGraphQLRequest } from '@/api/graphql';
import { useAuth } from '@/auth/AuthContext';
import { mockAuth } from '@/auth/config';
import { mockJoinApi } from '@/mocks/join';

import { createJoinApi } from './api';
import type { JoinApi } from './types';

export function useJoinApi(): JoinApi {
  const { getAccessToken } = useAuth();
  return useMemo(
    () => (mockAuth ? mockJoinApi : createJoinApi(createGraphQLRequest(getAccessToken))),
    [getAccessToken],
  );
}

// Runs `refresh` when the screen comes into focus, when the app returns to the foreground
// and every `everyMs` while the screen is showing, so a request approved elsewhere
// shows up without a pull.
export function useRefreshWhileVisible(refresh: () => void | Promise<void>, everyMs = 30_000) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      const run = () => void latest.current();
      run();
      const timer = setInterval(run, everyMs);
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') run();
      });
      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [everyMs]),
  );
}
