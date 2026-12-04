'use client';

import { useRef, useState } from 'react';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { CodeIcon } from '@/components/icons/code';
import { CopyIcon } from '@/components/icons/copy';
import { ExternalIcon } from '@/components/icons/external';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

/*
 * The menu beside a docs page's title: the page as Markdown, to copy or to
 * read, and the page handed to an assistant. The assistants are opened by
 * the one address form each documents for a prompt filled in ahead:
 * ChatGPT's `chatgpt.com/?q=` and the Claude app's
 * `claude://claude.ai/new?q=`, which opens the app with the prompt in its
 * box for the reader to send. The prompt names the page's Markdown, so the
 * assistant reads the page as it is.
 */

/** The prompt an assistant is opened with, for a page's Markdown. */
export function pagePrompt(markdown: string): string {
  return `Read ${markdown} and help me use it in my project. It is a page of the Drawsmith docs. Follow its files as they are.`;
}

/** What the confirmation says, and for how long it stays. */
const SAID_FOR_MS = 2400;

/**
 * The page menu. `markdown` is the absolute address of the page's
 * Markdown, `path` the same address on this site.
 */
export function PageMenu({
  markdown,
  path,
}: {
  markdown: string;
  path: string;
}) {
  const [said, setSaid] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = (words: string) => {
    setSaid(words);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(''), SAID_FOR_MS);
  };
  const copy = async () => {
    try {
      const text = fetch(path).then(r => {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      });
      // Safari keeps the click's permission for a write whose content is
      // still arriving, but only as a clipboard item.
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write)
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })),
          }),
        ]);
      else await navigator.clipboard.writeText(await text);
      say('Copied the page as Markdown');
    } catch {
      say('Could not copy. Use View as Markdown instead.');
    }
  };
  const prompt = encodeURIComponent(pagePrompt(markdown));
  return (
    <div className='page-menu'>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant='plain' size='sm' className='page-menu-button'>
            Markdown and AI
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='end'
          collisionPadding={16}
          className='page-menu-items'
        >
          <DropdownMenuItem onSelect={() => void copy()}>
            <CopyIcon />
            Copy page as Markdown
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={path} className='page-menu-link'>
              <CodeIcon />
              View as Markdown
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a
              href={`claude://claude.ai/new?q=${prompt}`}
              className='page-menu-link'
            >
              <ExternalIcon />
              Open in the Claude app
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a
              href={`https://chatgpt.com/?q=${prompt}`}
              className='page-menu-link'
              target='_blank'
              rel='noreferrer'
            >
              <ExternalIcon />
              Open in ChatGPT
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <p
        className='page-menu-said'
        role='status'
        data-shown={said ? '' : undefined}
      >
        {said}
      </p>
    </div>
  );
}
