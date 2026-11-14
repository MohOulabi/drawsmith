import type { Metadata } from 'next';
import { HomePage } from '~/home/home-page';
import { homeMetadata } from '~/home/metadata';

export const metadata: Metadata = homeMetadata('ar');

export default function ArabicHome() {
  return <HomePage lang='ar' />;
}
