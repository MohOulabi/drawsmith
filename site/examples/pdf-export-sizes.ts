/* The PDFs the docs site keeps for its PDF example, by paper, and each
   one's page size as the route's header says it. */

/** Each paper's page size in points, as the route's header says it. */
export const PDF_PAGE_SIZES: Readonly<Record<string, string>> = {
  fit: '633 by 144',
  a4: '842 by 595',
  letter: '792 by 612',
  a3: '1191 by 842',
};
