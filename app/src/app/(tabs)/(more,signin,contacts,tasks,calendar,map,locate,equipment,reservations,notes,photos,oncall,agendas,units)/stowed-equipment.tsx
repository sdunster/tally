import { useLocalSearchParams } from 'expo-router';

import { StowedEquipmentScreen } from '@/stowage/StowedEquipmentScreen';

export default function StowedEquipment() {
  const { id, item } = useLocalSearchParams<{ id: string; item?: string }>();
  return <StowedEquipmentScreen id={id} itemId={item} />;
}
