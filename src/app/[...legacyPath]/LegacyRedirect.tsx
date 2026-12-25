'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LegacyRedirect({ destination }: { destination: string }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(destination + window.location.search + window.location.hash);
  }, [destination, router]);

  return null;
}
