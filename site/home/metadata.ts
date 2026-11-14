import type { Metadata } from 'next';
import { SITE } from '~/lib/site';
import { COPY, type Lang } from './copy';

/** The address of the home page in each language. */
export const HOME_PATHS: Record<Lang, string> = { en: '/', ar: '/ar' };

/** What the home page in `lang` says to search engines and share cards:
 *  its title and description, its address, the other language's, and its
 *  card. */
export function homeMetadata(lang: Lang): Metadata {
  const t = COPY[lang];
  const image = `/og/home${lang === 'ar' ? '-ar' : ''}.png`;
  return {
    title: { absolute: t.title },
    description: t.description,
    alternates: {
      canonical: HOME_PATHS[lang],
      languages: { en: HOME_PATHS.en, ar: HOME_PATHS.ar },
    },
    openGraph: {
      type: 'website',
      siteName: SITE.name,
      title: t.title,
      description: t.description,
      url: HOME_PATHS[lang],
      locale: lang,
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: t.title,
      description: t.description,
      images: [image],
    },
  };
}

/** The address of the editor page in each language. */
export const EDITOR_PATHS: Record<Lang, string> = {
  en: '/editor',
  ar: '/ar/editor',
};

/** What the editor page in `lang` says to search engines and share
 *  cards. */
export function editorMetadata(lang: Lang): Metadata {
  const t = COPY[lang];
  const description =
    lang === 'ar'
      ? 'محرّر Lineweight كاملًا على مخطط تجريبي: عرض تجريبي لا يحفظ شيئًا.'
      : 'Lineweight’s whole editor on a sample diagram: a demo, nothing is saved.';
  const image = '/og/editor.png';
  return {
    title: { absolute: `${t.editorPage.title} · ${SITE.name}` },
    description,
    alternates: {
      canonical: EDITOR_PATHS[lang],
      languages: { en: EDITOR_PATHS.en, ar: EDITOR_PATHS.ar },
    },
    openGraph: {
      type: 'website',
      siteName: SITE.name,
      title: t.editorPage.title,
      description,
      url: EDITOR_PATHS[lang],
      locale: lang,
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: t.editorPage.title,
      description,
      images: [image],
    },
  };
}
