import type { Metadata } from 'next';
import { HomePage } from '~/home/home-page';
import { homeMetadata } from '~/home/metadata';

export const metadata: Metadata = homeMetadata('en');

export default function Home() {
  return <HomePage lang='en' />;
}
