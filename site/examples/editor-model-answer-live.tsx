'use client';

import { AnswerEditor } from './editor-model-answer/src/answer-editor';
import './page-answers-replies';

/** The editor that takes a model's answer, with the answer given in the
 *  page by the example's own stand-in, since the docs have no server. */
export function EditorModelAnswerLive() {
  return <AnswerEditor />;
}
