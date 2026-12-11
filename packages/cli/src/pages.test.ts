import { describe, expect, it } from 'vitest';
import { pageFileNames, pickPage } from './pages';
import { formatProblem, jsonReport } from './report';

describe('the names pages are written under', () => {
  it('are made safe, unique without regard to case, and the same every time', () => {
    const pages = [
      { id: 'a', name: 'Overview' },
      { id: 'b', name: 'overview' },
      { id: 'c', name: 'Q3 / plans: draft?' },
      { id: 'page:4' },
      { id: 'e', name: '...' },
      { id: 'f', name: 'ملخص' },
      { id: 'g', name: 'Overview-2' },
    ];
    expect(pageFileNames(pages)).toEqual([
      'Overview',
      'overview-2',
      'Q3-plans-draft',
      'page-4',
      'page-5',
      'ملخص',
      'Overview-2-2',
    ]);
    expect(pageFileNames(pages)).toEqual(pageFileNames(pages));
  });
});

describe('picking a page', () => {
  const pages = [
    { id: 'one', name: '2' },
    { id: 'two', name: 'Second' },
  ];
  it('reads an id first, then a name, then a place from 1', () => {
    expect(pickPage(pages, 'two')).toBe(1);
    expect(pickPage(pages, 'Second')).toBe(1);
    // a name that is a number wins over the place
    expect(pickPage(pages, '2')).toBe(0);
    expect(pickPage(pages, '1')).toBe(0);
    expect(pickPage(pages, '3')).toBeUndefined();
    expect(pickPage(pages, '0')).toBeUndefined();
  });
});

describe('a problem about a page', () => {
  it('names the page before the path, and in the JSON report', () => {
    const problem = {
      severity: 'error' as const,
      code: 'invalid-shape',
      message: 'No such shape.',
      line: 3,
      column: 5,
      path: 'pages[1].doc.nodes[0].shape',
      page: 'details',
    };
    expect(formatProblem('flow.drawsmith', problem)).toBe(
      'flow.drawsmith:3:5: error: page "details": pages[1].doc.nodes[0].shape: No such shape. [invalid-shape]'
    );
    const report = JSON.parse(
      jsonReport('check', 1, [
        {
          file: 'flow.drawsmith',
          status: 'failed',
          outputs: [],
          problems: [problem],
        },
      ])
    );
    expect(report.reportVersion).toBe(1);
    expect(Object.keys(report.files[0].problems[0])).toEqual([
      'severity',
      'code',
      'message',
      'line',
      'column',
      'path',
      'page',
    ]);
  });
});
