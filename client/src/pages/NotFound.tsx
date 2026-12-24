import { MissingState } from '@/components/ui';
import { PhoneBar } from '@/components/ui/PhoneBar';

export function NotFound() {
  return (
    <>
      <PhoneBar title="Pinako" />
      <MissingState title="Page not found" />
    </>
  );
}
