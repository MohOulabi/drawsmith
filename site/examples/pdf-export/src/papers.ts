import type { PdfPaper } from '@drawsmith/export/pdf';

// [!mark papers:6] [!note A sheet centres the diagram inside a margin of 36 points and only ever scales it down.]
export const PAPERS: { value: string; label: string; paper: PdfPaper }[] = [
  { value: 'fit', label: 'Diagram size', paper: 'fit' },
  { value: 'a4', label: 'A4', paper: { size: 'a4', margin: 36 } },
  { value: 'letter', label: 'Letter', paper: { size: 'letter', margin: 36 } },
  { value: 'a3', label: 'A3', paper: { size: 'a3', margin: 36 } },
];

/** The paper for a value people chose, or the diagram's own size. */
export function paperFor(value: string | null): PdfPaper {
  return PAPERS.find(each => each.value === value)?.paper ?? 'fit';
}
