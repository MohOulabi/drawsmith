import type { Words } from '../wall/cards';

/** The poster's own words, which the diagrams do not hold. */
export const POSTER = {
  headingFirst: {
    en: 'Fifteen front end patterns,',
    ar: 'خمسة عشر نمطًا للواجهات الأمامية،',
  },
  headingSecond: {
    en: 'drawn from one file.',
    ar: 'مرسومة من ملف واحد.',
  },
  lead: {
    en: 'Each diagram is drawn by Drawsmith from the same documents the editor opens, in one theme. Change the look or the language and every card is drawn again.',
    ar: 'يرسم Drawsmith كل مخطط هنا من المستندات نفسها التي يفتحها المحرر، بسمة واحدة. غيّر المظهر أو اللغة فيُعاد رسم كل البطاقات.',
  },
  look: { en: 'Look', ar: 'المظهر' },
  language: { en: 'Language', ar: 'اللغة' },
  otherLanguage: { en: 'العربية', ar: 'English' },
  wholeWall: { en: 'Open the wall in the editor', ar: 'افتح اللوحة في المحرر' },
  editor: { en: 'Editor', ar: 'المحرر' },
  open: { en: 'Open in the editor', ar: 'افتح في المحرر' },
  made: { en: 'Made with Drawsmith', ar: 'صُنع باستخدام Drawsmith' },
  cards: { en: 'The patterns', ar: 'الأنماط' },
} as const satisfies Record<string, Words>;
