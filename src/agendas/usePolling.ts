import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

// Calls `tick` every `ms` while `enabled`, the screen is focused and the app is in the
// foreground: it stops when the screen loses focus or the app goes to the background, and
// ticks once at once when either comes back.
export function usePolling(enabled: boolean, tick: () => void, ms: number) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let timer: ReturnType<typeof setInterval> | null = null;
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };
      const start = () => {
        stop();
        timer = setInterval(tick, ms);
      };
      if (AppState.currentState === 'active') start();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          tick();
          start();
        } else stop();
      });
      return () => {
        stop();
        sub.remove();
      };
    }, [enabled, tick, ms]),
  );
}
