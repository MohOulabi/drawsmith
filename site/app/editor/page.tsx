import '~/home/editor.css';
import type { Metadata } from 'next';
import { EditorPage } from '~/home/editor-page';
import { editorSample } from '~/home/editor-sample';
import { editorMetadata } from '~/home/metadata';

export const metadata: Metadata = editorMetadata('en');

export default function Page() {
  return <EditorPage lang='en' sample={editorSample('en')} />;
}
