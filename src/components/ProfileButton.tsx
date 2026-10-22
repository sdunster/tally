import { Link } from 'expo-router';
import { Pressable } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Avatar } from './Avatar';

export function ProfileButton() {
  const { user } = useAuth();
  return (
    <Link href="/profile" asChild>
      <Pressable accessibilityRole="button" accessibilityLabel="Profile and settings" hitSlop={8}>
        <Avatar name={user?.name ?? '?'} size={30} />
      </Pressable>
    </Link>
  );
}
