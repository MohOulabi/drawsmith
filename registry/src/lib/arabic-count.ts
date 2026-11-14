/*
 * Counting in Arabic, for every dictionary of the editor's words. Arabic
 * gives one, two, three to ten, eleven to ninety-nine and the hundreds
 * each their own form of the noun, which `Intl.PluralRules('ar')` tells
 * apart, and nought a form of its own where a sentence says it.
 */

const PLURAL = new Intl.PluralRules('ar');
const NUMBER = new Intl.NumberFormat('ar');

/** The forms of a counted noun, `#` standing for the number in Arabic
 *  digits: one, two, three to ten (`few`, the plural), eleven to
 *  ninety-nine (`many`, the singular in the accusative), and the rest
 *  (`other`, the singular after a hundred). `zero` is used for nought
 *  when given; otherwise nought takes `other`. */
export interface ArabicForms {
  readonly zero?: string;
  readonly one: string;
  readonly two: string;
  readonly few: string;
  readonly many: string;
  readonly other: string;
}

/** `n` with the form of the noun its number takes. */
export function arabicCount(n: number, forms: ArabicForms): string {
  const form = PLURAL.select(n) as keyof ArabicForms;
  const text = forms[form] ?? forms.other;
  return text.replace('#', NUMBER.format(n));
}

/** Nodes, as the subject of a sentence. */
export const AR_NODES: ArabicForms = {
  one: 'عقدة واحدة',
  two: 'عقدتان',
  few: '# عقد',
  many: '# عقدة',
  other: '# عقدة',
};

/** Edges, as the subject of a sentence. */
export const AR_EDGES: ArabicForms = {
  one: 'وصلة واحدة',
  two: 'وصلتان',
  few: '# وصلات',
  many: '# وصلة',
  other: '# وصلة',
};
