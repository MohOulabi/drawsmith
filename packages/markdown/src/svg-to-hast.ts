// The SVG string `renderSvg` writes, read into a hast element.
//
// The renderer writes a small, fixed subset of XML: elements with
// double-quoted attributes, text escaped as &amp; &lt; &gt; &quot;, and one
// <style> whose text holds no `<` and no `&`. Reading exactly that subset
// takes a few lines, where a general HTML parser would add parse5 to every
// site's build. Anything outside the subset throws, so a change to the
// renderer fails the tests here (which compare this reader with
// hast-util-from-html over the corpus) instead of drawing something wrong.
// hastscript's `s` turns attribute names into hast's property names, as
// every other hast tool expects them.

import type { Element, ElementContent } from 'hast';
import { s } from 'hastscript';

const TAG =
  /<(\/?)([A-Za-z][A-Za-z0-9-]*)((?:\s+[A-Za-z][A-Za-z0-9:-]*="[^"<]*")*)\s*(\/?)>/y;
const ATTR = /([A-Za-z][A-Za-z0-9:-]*)="([^"<]*)"/g;
const ENTITY = /&(amp|lt|gt|quot);/g;
const CHARS: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
};

function decode(text: string): string {
  if (text.includes('&') && /&(?!(amp|lt|gt|quot);)/.test(text))
    throw new Error('The SVG holds an entity the renderer never writes.');
  return text.replace(ENTITY, (_, name: string) => CHARS[name] ?? '');
}

/** Reads one SVG string written by `renderSvg` into a hast element. */
export function svgToHast(svg: string): Element {
  const stack: Element[] = [];
  let root: Element | undefined;
  let at = 0;
  while (at < svg.length) {
    if (svg[at] !== '<') {
      const end = svg.indexOf('<', at);
      const text = svg.slice(at, end === -1 ? svg.length : end);
      const parent = stack[stack.length - 1];
      if (!parent) throw new Error('The SVG has text outside its root.');
      parent.children.push({ type: 'text', value: decode(text) });
      at = end === -1 ? svg.length : end;
      continue;
    }
    TAG.lastIndex = at;
    const tag = TAG.exec(svg);
    if (!tag) throw new Error(`The SVG has markup it cannot read at ${at}.`);
    at = TAG.lastIndex;
    const [, closing, name = '', attributes = '', selfClosing] = tag;
    if (closing) {
      const open = stack.pop();
      if (
        open?.tagName !== name &&
        open?.tagName.toLowerCase() !== name.toLowerCase()
      )
        throw new Error(`The SVG closes <${name}> where it did not open it.`);
      continue;
    }
    const properties: Record<string, string> = {};
    for (const [, key = '', value = ''] of attributes.matchAll(ATTR))
      properties[key] = decode(value);
    const element = s(name, properties) as Element;
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(element as ElementContent);
    else if (root) throw new Error('The SVG has more than one root.');
    else root = element;
    if (!selfClosing) stack.push(element);
  }
  if (!root || stack.length > 0)
    throw new Error('The SVG ends before its root is closed.');
  return root;
}
