import { router } from 'expo-router';

import { MyMobile } from '@/account/MyMobile';
import { useAuth } from '@/auth/AuthContext';
import { ContactCard } from '@/contacts/ContactCard';
import { DirectoryProvider } from '@/directory/DirectoryContext';

// The user's own contact card, as other members see it, and the mobile number they share.
export default function MyDetails() {
  const { user } = useAuth();
  // Units open in the More tab, so leave the profile modal first: back to Profile, then
  // out of the modal.
  const openUnit = (id: string) => {
    router.back();
    router.back();
    router.navigate({ pathname: '/(tabs)/(more)/unit', params: { id } });
  };
  // The profile modal sits outside the tabs, so it needs its own directory to link units.
  return (
    <DirectoryProvider>
      <ContactCard id={user?.id ?? ''} onOpenUnit={openUnit} footer={<MyMobile />} />
    </DirectoryProvider>
  );
}
