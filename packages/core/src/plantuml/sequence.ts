/**
 * A PlantUML sequence diagram to a document. The lines are read into the
 * tree the Mermaid reader's sequence adapter takes, which turns it into
 * lifelines, messages, fragments, activation bars, notes and boxes as the
 * model describes them, so a sequence diagram reads the same whichever
 * notation it came in. What only PlantUML has is settled here: `return`,
 * the `++`, `--`, `**` and `!!` marks on a message, `group` frames, and
 * colours.
 *
 * Ids: participants keep their PlantUML names (the name after `as` when
 * there is one); messages, fragments, activations, notes and boxes are
 * `message:<n>`, `fragment:<n>`, `activation:<n>`, `note:<n>` and `box:<n>`,
 * as for Mermaid.
 */

import { sequenceToDoc } from '../mermaid/sequence';
import type { Warnings } from '../mermaid/warnings';
import type {
  Label,
  SeqBox,
  SeqFragment,
  SeqFragmentOp,
  SeqHead,
  SeqMessage,
  SeqParticipant,
  SeqSection,
  SeqStatement,
  SequenceDiagram,
  Span,
} from '../mermaid-parser';
import type { DiagramDoc, NodeStyle } from '../model/types';
import type { Walk } from './common';
import { invalid, NAME, next, once, shared, until } from './common';
import { toLabel, unquote } from './labels';
import type { Line } from './source';
import { sub } from './span';
import { mergeStyles, plantColor, readInline, skinStyle } from './style';

const KINDS =
  'participant|actor|boundary|control|entity|database|collections|queue';
const DECL = new RegExp(
  `^(create\\s+)?(${KINDS})\\s+(${NAME})(?:\\s+as\\s+(${NAME}))?((?:\\s+order\\s+-?\\d+|\\s*<<[^>]*>>|\\s+#[^\\s]+)*)\\s*$`,
  'iu'
);
const END = String.raw`"[^"]*"|[\p{L}\p{N}_$@][\p{L}\p{N}_$@.]*|\[|\]|\?`;
const ARROW = String.raw`(?:(?<![\p{L}\p{N}_])[xo])?(?:<<|<|\\\\|\\|\/\/|\/)?-(?:\[[^\]]*\])?-?(?:>>|>|\\\\|\\|\/\/|\/)?(?:[xo](?![\p{L}\p{N}_]))?`;
const MESSAGE = new RegExp(
  `^(${END})?\\s*(${ARROW})\\s*(${END})?\\s*((?:\\+\\+|--|\\*\\*|!!)+(?:\\s*#\\S+)?)?\\s*(?::(.*))?$`,
  'u'
);
const NOTE =
  /^([hr]?note)\s+(left|right|over|across)(?:\s+of)?\s*([^:#]*?)\s*(#[^\s:]+)?\s*(?::(.*))?$/i;
const GROUP = /^(alt|opt|loop|par2?|break|critical|group)\b\s*(.*)$/i;

/** A body being read: the top level, a group's section, or a box. */
interface Open {
  body: SeqStatement[];
  /** The group or box it belongs to. */
  frame?: SeqFragment | SeqBox;
  line?: Line;
}

/** A call still answered by `return`: who was called, by whom. */
interface Call {
  callee: string;
  caller: string;
}

export function plantSequenceToDoc(w: Walk, warnings: Warnings): DiagramDoc {
  const { say } = w;
  const top: SeqStatement[] = [];
  const stack: Open[] = [{ body: top }];
  const styles = new Map<string, NodeStyle>();
  const kinds = new Map<string, string>();
  /** Fragments counted as the adapter counts them, with group labels. */
  let fragments = 0;
  const groupLabels = new Map<number, string>();
  const calls: Call[] = [];
  let lastMessage: SeqMessage | undefined;
  /** Messages so far, counted as the adapter counts them, and the index
   *  of the last one. */
  let count = 0;
  let lastIndex = -1;
  /** Where `**` and `!!` create and destroy a lifeline: at their
   *  message. */
  const createAt = new Map<string, number>();
  const destroyAt = new Map<string, number>();

  const body = (): SeqStatement[] => (stack[stack.length - 1] as Open).body;
  const label = (raw: string, at: Span): Label => toLabel(say, raw, at);
  const nameOf = (raw: string): string => unquote(raw);

  for (let line = next(w); line; line = next(w)) {
    const t = line.text;
    if (shared(w, line)) continue;

    const decl = DECL.exec(t);
    if (decl) {
      const [, create, kind = '', a = '', b, extra = ''] = decl;
      // `participant "Long name" as L`: L is the id and the quoted text
      // the name shown; `participant L as "Long name"` says the same.
      let id = nameOf(a);
      let shown: string | undefined;
      if (b !== undefined) {
        if (a.startsWith('"') || !b.startsWith('"')) {
          id = nameOf(b);
          shown = nameOf(a);
        } else shown = nameOf(b);
      } else if (a.startsWith('"')) shown = id;
      const lower = kind.toLowerCase();
      const p: SeqParticipant = {
        kind: 'participant',
        id,
        idSpan: sub(line, t.indexOf(a), t.indexOf(a) + a.length),
        actor: lower === 'actor',
        create: create !== undefined,
        span: line.span,
      };
      if (shown !== undefined && shown !== id)
        p.alias = label(shown, line.span);
      if (lower !== 'participant' && lower !== 'actor')
        p.props = [
          { key: 'type', value: lower, quoted: false, span: line.span },
        ];
      kinds.set(id, lower);
      const colour = /\s#(\S+)/.exec(extra)?.[1];
      if (colour) styles.set(id, readInline(colour, line.span, say, w.styled));
      if (/<</.test(extra))
        once(
          w,
          'stereotype',
          'unsupported-feature',
          'A participant stereotype is not drawn; the participant is.',
          line.span
        );
      if (/\border\b/i.test(extra))
        once(
          w,
          'order',
          'unsupported-feature',
          'A participant order is not kept: participants are drawn in the order they are first named.',
          line.span
        );
      body().push(p);
      continue;
    }

    const create = /^create\s+(\S+)\s*$/i.exec(t);
    if (create) {
      const id = nameOf(create[1] as string);
      body().push({
        kind: 'participant',
        id,
        idSpan: sub(line, t.indexOf(create[1] as string)),
        actor: false,
        create: true,
        span: line.span,
      });
      continue;
    }

    const act =
      /^(activate|deactivate|destroy)\s+(\S+)(?:\s+(#\S+))?\s*$/i.exec(t);
    if (act) {
      const verb = (act[1] as string).toLowerCase() as
        | 'activate'
        | 'deactivate'
        | 'destroy';
      const id = nameOf(act[2] as string);
      const idSpan = sub(line, t.indexOf(act[2] as string));
      if (act[3]) w.styled.note('the colour of an activation', line.span);
      if (verb === 'destroy') destroy(id);
      else {
        body().push({ kind: verb, id, idSpan, span: line.span });
        if (verb === 'activate')
          calls.push({
            callee: id,
            caller:
              lastMessage && lastMessage.to === id ? lastMessage.from : id,
          });
        else popCall(id);
      }
      continue;
    }

    const ret = /^return\b\s*(.*)$/i.exec(t);
    if (ret) {
      const call = calls.pop();
      if (!call) {
        say(
          'unmatched-activation',
          'warning',
          'This "return" has no call to answer: no activation is open. It was skipped.',
          line.span
        );
        continue;
      }
      message(
        call.callee,
        line.span,
        call.caller,
        line.span,
        '-->',
        'dotted',
        'arrow',
        false,
        '-',
        label((ret[1] as string).trim(), line.span),
        line.span
      );
      continue;
    }

    const group = GROUP.exec(t);
    if (group) {
      const word = (group[1] as string).toLowerCase();
      const op: SeqFragmentOp =
        word === 'group'
          ? 'critical'
          : word === 'par2'
            ? 'par'
            : (word as SeqFragmentOp);
      const rest = (group[2] as string).trim();
      const section: SeqSection = {
        keyword: word === 'par2' ? 'par' : word,
        body: [],
        span: line.span,
      };
      if (word === 'group') {
        // `group Label [second]` shows Label on the tab; the bracket is
        // the guard.
        const m = /^(.*?)\s*(?:\[(.*)\])?\s*$/.exec(rest);
        groupLabels.set(fragments, m?.[1] || 'group');
        if (m?.[2]) section.label = label(m[2], line.span);
      } else if (rest) section.label = label(rest, line.span);
      const frag: SeqFragment = {
        kind: 'fragment',
        op,
        sections: [section],
        closed: false,
        span: line.span,
      };
      fragments++;
      body().push(frag);
      stack.push({ body: section.body, frame: frag, line });
      continue;
    }

    const els = /^else\b\s*(.*)$/i.exec(t);
    if (els) {
      const open = stack[stack.length - 1] as Open;
      if (open.frame?.kind !== 'fragment') {
        say(
          'invalid-line',
          'warning',
          'An "else" outside a group; it was skipped.',
          line.span
        );
        continue;
      }
      const section: SeqSection = {
        keyword: 'else',
        body: [],
        span: line.span,
      };
      const rest = (els[1] as string).trim();
      if (rest) section.label = label(rest, line.span);
      open.frame.sections.push(section);
      open.body = section.body;
      continue;
    }

    const box = /^box\b\s*(.*)$/i.exec(t);
    if (box) {
      const rest = (box[1] as string).trim();
      const colour = /(?:^|\s)(#\S+)\s*$/.exec(rest);
      const title = (colour ? rest.slice(0, colour.index) : rest).trim();
      const frame: SeqBox = {
        kind: 'box',
        body: [],
        closed: false,
        span: line.span,
        ...(title ? { title: label(unquote(title), line.span) } : {}),
        ...(colour
          ? (() => {
              const c = plantColor(colour[1] as string);
              if (!c) {
                say(
                  'invalid-value',
                  'warning',
                  `"${colour[1]}" is not a colour this reader knows.`,
                  line.span
                );
                return {};
              }
              return { color: c.color };
            })()
          : {}),
      };
      if (stack.length > 1) {
        say(
          'unsupported-feature',
          'warning',
          'A box inside a group or another box is not kept; its participants are read where they are.',
          line.span
        );
        continue;
      }
      body().push(frame);
      stack.push({ body: frame.body, frame, line });
      continue;
    }

    if (/^end(?:\s+box)?\s*$/i.test(t)) {
      const open = stack[stack.length - 1] as Open;
      if (!open.frame || (/box/i.test(t) && open.frame.kind !== 'box')) {
        say(
          'unexpected-end',
          'warning',
          `"${t}" closes nothing; it was skipped.`,
          line.span
        );
        continue;
      }
      open.frame.closed = true;
      stack.pop();
      continue;
    }

    const note = NOTE.exec(t);
    if (note) {
      readNote(line, note);
      continue;
    }

    const ref = /^ref\s+over\s+([^:]+?)\s*(?::(.*))?$/i.exec(t);
    if (ref) {
      const ids = (ref[1] as string).split(',').map(s => nameOf(s));
      const text =
        ref[2] !== undefined
          ? (ref[2] as string).trim()
          : until(w, /^end\s*ref\b/i, line, 'reference')
              .map(l => l.text)
              .join('\n');
      once(
        w,
        'ref',
        'approximate-shape',
        'A "ref" frame is drawn as a note over its participants.',
        line.span
      );
      body().push({
        kind: 'note',
        placement: 'over',
        ids: ids
          .slice(0, 1)
          .concat(ids.length > 1 ? [ids[ids.length - 1] as string] : []),
        text: label(`ref: ${text}`, line.span),
        span: line.span,
      });
      continue;
    }

    const auto = /^autonumber\b\s*(.*)$/i.exec(t);
    if (auto) {
      body().push({
        kind: 'autonumber',
        off: /^stop\b|^off\b/i.test(auto[1] as string),
        span: line.span,
      });
      continue;
    }
    if (/^autoactivate\b/i.test(t)) {
      once(
        w,
        'autoactivate',
        'unsupported-feature',
        '"autoactivate" is not applied: activations are read where they are written.',
        line.span
      );
      continue;
    }
    if (/^==.*==$/.test(t)) {
      once(
        w,
        'divider',
        'unsupported-feature',
        'Dividers ("== ... ==") are not drawn: the document has no place for them. Later ones are not reported.',
        line.span
      );
      continue;
    }
    if (/^\.\.\.(?:.*\.\.\.)?$/.test(t)) {
      once(
        w,
        'delay',
        'unsupported-feature',
        'Delays ("...") are not drawn. Later ones are not reported.',
        line.span
      );
      continue;
    }
    if (/^\|\|\d*\|\|?$/.test(t)) {
      once(
        w,
        'space',
        'unsupported-feature',
        'Extra space ("|||") is not kept. Later spaces are not reported.',
        line.span
      );
      continue;
    }

    const msg = MESSAGE.exec(t);
    if (msg && (msg[1] || msg[3]) && /[<>\\/xo]/.test(msg[2] as string)) {
      readMessage(line, msg);
      continue;
    }
    invalid(w, line, 'sequence');
  }

  for (const open of stack.slice(1)) {
    if (open.line)
      say(
        'unclosed-block',
        'info',
        `This ${open.frame?.kind === 'box' ? 'box' : 'group'} is never closed with "end"; it runs to the end of the diagram.`,
        open.line.span
      );
  }

  function popCall(id: string): void {
    for (let i = calls.length - 1; i >= 0; i--)
      if ((calls[i] as Call).callee === id) {
        calls.splice(i, 1);
        return;
      }
  }

  /** `destroy X` right after a message to or from X ends the lifeline at
   *  that message, where PlantUML draws the cross; anywhere else, at the
   *  next message. */
  function destroy(id: string): void {
    const last = lastMessage;
    const at =
      last && lastIndex === count - 1 && (last.to === id || last.from === id)
        ? count - 1
        : count;
    destroyAt.set(id, at);
  }

  function message(
    from: string,
    fromSpan: Span,
    to: string,
    toSpan: Span,
    arrow: string,
    lineKind: 'solid' | 'dotted',
    head: SeqHead,
    both: boolean,
    activation: '+' | '-' | undefined,
    text: Label,
    span: Span
  ): SeqMessage {
    const m: SeqMessage = {
      kind: 'message',
      from,
      fromSpan,
      to,
      toSpan,
      arrow,
      line: lineKind,
      head,
      both,
      text,
      span,
      ...(activation ? { activation } : {}),
    };
    body().push(m);
    lastMessage = m;
    lastIndex = count++;
    return m;
  }

  function readMessage(line: Line, m: RegExpExecArray): void {
    const t = line.text;
    const [, rawA = '', arrow = '', rawB = '', marks = '', text] = m;
    if (
      !rawA ||
      !rawB ||
      ['[', ']', '?'].includes(rawA) ||
      ['[', ']', '?'].includes(rawB)
    ) {
      say(
        'unsupported-feature',
        'warning',
        'A message from or to the edge of the diagram ("[", "]" or "?") is not kept: a message joins two participants.',
        line.span
      );
      return;
    }
    const reversed =
      /^[xo]?(?:<|\\|\/)/.test(arrow) && !/(?:>|\\|\/)[xo]?$/.test(arrow);
    const both = /^[xo]?</.test(arrow) && />[xo]?$/.test(arrow);
    const [from, to] = reversed ? [rawB, rawA] : [rawA, rawB];
    const fromAt = t.indexOf(from);
    const toAt = t.indexOf(to, reversed ? 0 : fromAt + from.length);
    const inner = /-(?:\[([^\]]*)\])?(-)?/.exec(arrow);
    const dotted = inner?.[2] !== undefined;
    if (inner?.[1] !== undefined) {
      if (/#\S+/.test(inner[1] as string))
        w.styled.note('the colour of a message', line.span);
      if (/dashed|dotted|bold|thickness/.test(inner[1] as string))
        w.styled.note('a line style', line.span);
    }
    const end = reversed
      ? (/^([xo]?)(<<|<|\\\\|\\|\/\/|\/)?/.exec(arrow) as RegExpExecArray)
      : (/(>>|>|\\\\|\\|\/\/|\/)?([xo]?)$/.exec(arrow) as RegExpExecArray);
    const shape = (reversed ? end[2] : end[1]) ?? '';
    const mark = (reversed ? end[1] : end[2]) ?? '';
    let head: SeqHead =
      shape === '>>' || shape === '<<' ? 'open' : shape ? 'arrow' : 'none';
    if (mark === 'x') head = 'cross';
    else if (mark === 'o')
      once(
        w,
        'circle-head',
        'approximate-head',
        'A message ending in a circle ("o") is drawn with its arrowhead.',
        line.span
      );
    if (/\\|\//.test(shape))
      once(
        w,
        'half-head',
        'approximate-head',
        'A half arrowhead ("\\" or "/") is drawn as a whole one.',
        line.span
      );
    if (head === 'none' && !mark) head = 'arrow';
    const fromName = nameOf(from);
    const toName = nameOf(to);
    const fromSpan = sub(line, fromAt, fromAt + from.length);
    const toSpan = sub(line, toAt, toAt + to.length);
    // `**` creates the receiver at this message, `!!` destroys it here.
    if (marks.includes('**')) createAt.set(toName, count);
    if (marks.includes('!!')) destroyAt.set(toName, count);
    if (/#\S+/.test(marks))
      w.styled.note('the colour of an activation', line.span);
    const activate = marks.includes('++');
    const deactivate = marks.includes('--');
    message(
      fromName,
      fromSpan,
      toName,
      toSpan,
      arrow,
      dotted ? 'dotted' : 'solid',
      head,
      both,
      activate ? '+' : deactivate ? '-' : undefined,
      label(
        (text ?? '').trim(),
        text !== undefined ? sub(line, t.lastIndexOf(text)) : line.span
      ),
      line.span
    );
    if (activate) calls.push({ callee: toName, caller: fromName });
    if (deactivate) {
      popCall(fromName);
      // `++` and `--` together: the receiver starts and the sender ends,
      // which the tree says with a `deactivate` after the message.
      if (activate)
        body().push({
          kind: 'deactivate',
          id: fromName,
          idSpan: fromSpan,
          span: line.span,
        });
    }
  }

  function readNote(line: Line, m: RegExpExecArray): void {
    const [, , where = '', targets = '', colour, inline] = m;
    const side = where.toLowerCase();
    let ids = targets
      .split(',')
      .map(s => nameOf(s))
      .filter(Boolean);
    const text =
      inline !== undefined
        ? inline.trim()
        : until(w, /^end\s*[hr]?note\b|^endnote\b/i, line, 'note')
            .map(l => l.text)
            .join('\n');
    if (colour) w.styled.note('the colour of a note', line.span);
    if (side === 'across') {
      const seen: string[] = [];
      for (const st of top)
        if (st.kind === 'participant' && !seen.includes(st.id))
          seen.push(st.id);
      ids = seen.length
        ? [seen[0] as string, seen[seen.length - 1] as string]
        : [];
    }
    if (!ids.length) {
      // `note left` with no participant belongs to the message before it.
      if (lastMessage && side !== 'over' && side !== 'across') {
        ids = [side === 'left' ? lastMessage.from : lastMessage.to];
        once(
          w,
          'message-note',
          'approximate-position',
          'A note on a message is placed beside the participant at that end of it.',
          line.span
        );
      } else {
        say(
          'invalid-line',
          'warning',
          'This note names no participant and follows no message; it was skipped.',
          line.span
        );
        return;
      }
    }
    body().push({
      kind: 'note',
      placement: side === 'left' ? 'left' : side === 'right' ? 'right' : 'over',
      ids: ids.slice(0, 2),
      text: label(text, line.span),
      span: line.span,
    });
  }

  const tree: SequenceDiagram = {
    type: 'sequence',
    keyword: 'sequence',
    headerSpan: w.lines[0]?.span ?? NOWHERE,
    fenced: false,
    directives: [],
    warnings: [],
    body: top,
  };
  const doc = sequenceToDoc(tree, warnings, false);

  for (const node of doc.nodes) {
    if (node.shape !== 'lifeline') continue;
    const made = createAt.get(node.id);
    const ended = destroyAt.get(node.id);
    if (made !== undefined) node.createAt = made;
    if (ended !== undefined) node.destroyAt = ended;
  }
  // Group frames show their own words on the tab.
  for (const node of doc.nodes) {
    const g = /^fragment:(\d+)$/.exec(node.id);
    const text = g ? groupLabels.get(Number(g[1])) : undefined;
    if (text !== undefined) node.label = text.slice(0, 200);
  }
  // Colours: a participant's own, over skinparam's for its kind.
  const skins = new Map<string, NodeStyle | undefined>();
  const skinOf = (kind: string): NodeStyle | undefined => {
    if (!skins.has(kind)) {
      const s = skinStyle(w.skin, kind);
      skins.set(kind, Object.keys(s).length ? s : undefined);
    }
    return skins.get(kind);
  };
  for (const node of doc.nodes) {
    const kind =
      node.shape === 'lifeline'
        ? (kinds.get(node.id) ??
          (node.icon === 'user' ? 'actor' : 'participant'))
        : node.shape === 'note'
          ? 'note'
          : node.shape === 'fragment'
            ? 'sequencegroup'
            : undefined;
    if (!kind) continue;
    const style = mergeStyles(
      skinOf(kind),
      node.shape === 'lifeline' ? styles.get(node.id) : undefined
    );
    if (style) node.style = mergeStyles(node.style, style);
  }
  for (const g of doc.groups ?? []) {
    const s = skinStyle(w.skin, 'box');
    if (Object.keys(s).length) g.style = mergeStyles(g.style, s);
  }
  return doc;
}

const NOWHERE: Span = {
  start: 0,
  end: 0,
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 1,
};
