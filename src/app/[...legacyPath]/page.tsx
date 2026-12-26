import { notFound } from 'next/navigation';
import LegacyRedirect from './LegacyRedirect';

const destinations = new Map([
  ['rejsy', '/cruises'],
  ['rejsy/dodaj', '/cruises/add'],
  ['rejsy/edytuj', '/cruises/edit'],
  ['przepisy', '/recipes'],
  ['przepisy/edytuj', '/recipes'],
  ['recipes/edit', '/recipes'],
  ['skladniki', '/supplies'],
]);

export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from(destinations.keys(), path => ({ legacyPath: path.split('/') }));
}

export default async function LegacyPage({ params }: { params: Promise<{ legacyPath: string[] }> }) {
  const destination = destinations.get((await params).legacyPath.join('/'));
  if (!destination) notFound();
  return <LegacyRedirect destination={destination} />;
}
