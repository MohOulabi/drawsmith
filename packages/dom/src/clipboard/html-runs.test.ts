import { describe, expect, it } from 'vitest';
import { runsFromHtml } from './html-runs';

describe('runsFromHtml', () => {
  it('reads bold, italic, underline, a line through and links, nothing else', () => {
    expect(
      runsFromHtml(
        '<b>Bold</b> <em>it</em> <u>under</u> <s>gone</s> <a href="https://example.com">site</a> <span style="color:red;font-size:30px">plain</span>'
      )
    ).toEqual([
      { text: 'Bold', fontWeight: 700 },
      { text: ' ' },
      { text: 'it', italic: true },
      { text: ' ' },
      { text: 'under', underline: true },
      { text: ' ' },
      { text: 'gone', strikethrough: true },
      { text: ' ' },
      { text: 'site', link: 'https://example.com' },
      { text: ' plain' },
    ]);
  });

  it('gives null for HTML with no look a label holds', () => {
    expect(runsFromHtml('<p style="color: blue">Hello</p>')).toBeNull();
    expect(runsFromHtml('')).toBeNull();
  });

  it('reads looks from styles, and Google Docs\u2019 wrapper as not bold', () => {
    expect(
      runsFromHtml(
        '<b style="font-weight:normal;" id="docs-internal-guid-1"><span style="font-weight:700">Big</span><span style="font-style:italic;text-decoration:underline line-through"> words</span></b>'
      )
    ).toEqual([
      { text: 'Big', fontWeight: 700 },
      {
        text: ' words',
        italic: true,
        underline: true,
        strikethrough: true,
      },
    ]);
  });

  it('refuses a link the one guard refuses, keeping the text', () => {
    expect(
      runsFromHtml('<a href="javascript:alert(1)">x</a> <b>y</b>')
    ).toEqual([{ text: 'x ' }, { text: 'y', fontWeight: 700 }]);
  });

  it('skips comments, style and script blocks, and what lies outside the fragment', () => {
    const html =
      'Version:0.9\r\nStartHTML:1\r\n<html><head><style>b { color: red }</style></head><body><!--StartFragment--><!--[if gte mso 9]><xml>junk</xml><![endif]--><b>kept</b><script>alert("no")</script><!--EndFragment--></body></html>';
    expect(runsFromHtml(html)).toEqual([{ text: 'kept', fontWeight: 700 }]);
  });

  it('reads a quoted > inside an attribute as part of the tag', () => {
    expect(runsFromHtml('<b title="a > b">x</b>')).toEqual([
      { text: 'x', fontWeight: 700 },
    ]);
  });

  it('closes misnested tags back to the one named', () => {
    expect(runsFromHtml('<b>a<i>b</b>c</i>')).toEqual([
      { text: 'a', fontWeight: 700 },
      { text: 'b', fontWeight: 700, italic: true },
      { text: 'c' },
    ]);
  });

  it('collapses white space and breaks lines at blocks and <br>', () => {
    expect(
      runsFromHtml(
        '<p>  one\n  <b>two</b>  </p><p>three<br><br>four</p><ul><li><i>a</i></li><li>b</li></ul>'
      )
    ).toEqual([
      { text: 'one ' },
      { text: 'two', fontWeight: 700 },
      { text: '\nthree\n\nfour\n\u2022 ' },
      { text: 'a', italic: true },
      { text: '\n\u2022 b' },
    ]);
  });

  it('keeps one space at either end of an inline fragment', () => {
    expect(runsFromHtml('<span style="color:red"> <u>new</u> </span>')).toEqual(
      [{ text: ' ' }, { text: 'new', underline: true }, { text: ' ' }]
    );
  });

  it('decodes entities, those for joiners and marks too', () => {
    expect(
      runsFromHtml('<b>&lt;a&gt; &amp; &#x41;&#66; m&zwnj;i&rlm;&nbsp;</b>')
    ).toEqual([{ text: '<a> & AB m\u200ci\u200f ', fontWeight: 700 }]);
  });

  it('reads long input in linear time', () => {
    const html = '<b>x</b>'.repeat(20000) + '<i'.repeat(20000);
    const t = performance.now();
    runsFromHtml(html);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
