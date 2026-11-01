import { router, useLocalSearchParams } from 'expo-router';

import { ContactCard } from '@/contacts/ContactCard';

export default function ContactDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <ContactCard
      id={id}
      titleFromName
      onOpenUnit={(unitId) => router.push({ pathname: '/unit', params: { id: unitId } })}
    />
  );
}
