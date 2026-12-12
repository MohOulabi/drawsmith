// The side panel. With one step selected it edits that step: its name,
// its type's settings and how it behaves in a test run, each change one
// undo step. With none it tells what the workflow does and what the rules
// find in it.

import type { DiagramNode, JsonValue, RuleReport } from '@drawsmith/core';
import { patch } from '@drawsmith/core/edit';
import {
  useCommand,
  useDiagramStore,
  useNode,
  useSelection,
} from '@drawsmith/react/edit';
import * as React from 'react';
import type { TestOutcome } from '../flow/handlers';
import {
  type AutomationStepTypes,
  type Field,
  fieldsOf,
  type StepTypeName,
  TYPE_WORDS,
} from '../flow/step-types';
import type { Workflow } from '../flow/workflows';
import { Icon, TypeIcon } from './icons';
import { useOutcomes } from './outcomes';

/** A text field that writes once, on Enter or on leaving it. */
function TextInput({
  id,
  value,
  long,
  mono,
  onCommit,
}: {
  id: string;
  value: string;
  long?: boolean | undefined;
  mono?: boolean | undefined;
  onCommit(next: string): void;
}): React.JSX.Element {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  const props = {
    id,
    value: draft,
    className: mono ? 'input mono' : 'input',
    spellCheck: !mono,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && (!long || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        commit();
      }
      if (e.key === 'Escape') setDraft(value);
    },
  };
  return long ? <textarea rows={3} {...props} /> : <input {...props} />;
}

function FieldRow({
  node,
  field,
  value,
  onSet,
}: {
  node: DiagramNode;
  field: Field;
  value: JsonValue | undefined;
  onSet(next: JsonValue): void;
}): React.JSX.Element {
  const id = `field-${node.id}-${field.key}`;
  let control: React.JSX.Element;
  if (field.type === 'choice')
    control = (
      <select
        id={id}
        className='input'
        value={String(value)}
        onChange={e => onSet(e.target.value)}
      >
        {field.choices.map(c => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    );
  else if (field.type === 'number')
    control = (
      <span className='number'>
        <input
          id={id}
          className='input mono'
          type='number'
          min={field.min}
          max={field.max}
          value={Number(value)}
          onChange={e => {
            const n = Number(e.target.value);
            if (e.target.value !== '' && n >= field.min && n <= field.max)
              onSet(n);
          }}
        />
        {field.unit ? <span className='unit'>{field.unit}</span> : null}
      </span>
    );
  else
    control = (
      <TextInput
        id={id}
        value={String(value ?? '')}
        long={field.type === 'long'}
        mono={field.mono}
        onCommit={onSet}
      />
    );
  return (
    <div className='field'>
      <label htmlFor={id}>{field.label}</label>
      {control}
    </div>
  );
}

const OUTCOMES: { value: TestOutcome; label: string }[] = [
  { value: 'succeeds', label: 'Succeeds' },
  { value: 'flaky', label: 'Fails once' },
  { value: 'fails', label: 'Fails' },
];

function StepForm({
  stepTypes,
  node,
}: {
  stepTypes: AutomationStepTypes;
  node: DiagramNode;
}): React.JSX.Element {
  const store = useDiagramStore();
  const remove = useCommand('deleteElements');
  const outcomes = useOutcomes();
  const type = stepTypes.typeOf(node) as StepTypeName;
  const settings = stepTypes.settingsOf(node);
  const ports = stepTypes.portsOf(node);
  const retries = type === 'http' && Number(settings.retries) > 0;
  const choices = OUTCOMES.filter(o => o.value !== 'flaky' || retries);
  const outcome = outcomes.of(node.id);
  const set = (key: string, next: JsonValue) =>
    store.run(patch, {
      id: node.id,
      set: { meta: { settings: { ...settings, [key]: next } } },
    });
  const takes = ports.ins.length
    ? [...new Set(ports.ins.flatMap(p => [p.accepts ?? 'anything'].flat()))]
    : [];
  const gives = [...new Set(ports.outs.map(p => p.type ?? 'anything'))];
  return (
    <section className='inspector' aria-labelledby='step-heading'>
      <header className='inspector-head'>
        <span
          className='card-icon'
          data-family={stepTypes.byName[type].data.family}
        >
          <TypeIcon type={type} size={18} />
        </span>
        <div>
          <p className='eyebrow'>{TYPE_WORDS[type]}</p>
          <h2 id='step-heading' className='inspector-title'>
            {node.label}
          </h2>
        </div>
      </header>
      <div className='field'>
        <label htmlFor={`name-${node.id}`}>Name</label>
        <TextInput
          id={`name-${node.id}`}
          value={node.label ?? ''}
          onCommit={label => store.run(patch, { id: node.id, set: { label } })}
        />
      </div>
      {fieldsOf(stepTypes, type).map(field => (
        <FieldRow
          key={field.key}
          node={node}
          field={field}
          value={settings[field.key]}
          onSet={next => set(field.key, next)}
        />
      ))}
      <p className='ports'>
        {takes.length ? (
          <>
            Takes <b>{takes.join(' or ')}</b>
            {gives.length && ports.outs.length ? ' · ' : ''}
          </>
        ) : (
          'Starts a run · '
        )}
        {ports.outs.length ? (
          <>
            Gives <b>{gives.join(' or ')}</b>
          </>
        ) : (
          'Ends its path'
        )}
      </p>
      <fieldset className='field test'>
        <legend>
          <Icon name='flask' size={14} /> In test runs
        </legend>
        <div className='segmented'>
          {choices.map(choice => (
            <label
              key={choice.value}
              data-checked={outcome === choice.value || undefined}
            >
              <input
                type='radio'
                name={`outcome-${node.id}`}
                value={choice.value}
                checked={outcome === choice.value}
                onChange={() => outcomes.set(node.id, choice.value)}
              />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button
        type='button'
        className='button quiet danger'
        disabled={!remove.enabled}
        onClick={() => remove.run()}
        aria-keyshortcuts={remove.shortcut?.aria}
      >
        <Icon name='trash' size={15} /> Delete step
      </button>
    </section>
  );
}

function Overview({
  workflow,
  problems,
}: {
  workflow: Workflow;
  problems: readonly RuleReport[];
}): React.JSX.Element {
  return (
    <section className='inspector' aria-labelledby='workflow-heading'>
      <p className='eyebrow'>Workflow</p>
      <h2 id='workflow-heading' className='inspector-title'>
        {workflow.name}
      </h2>
      <p className='about'>{workflow.about}</p>
      <h3 className='subhead'>
        {problems.length === 0
          ? 'Ready to run'
          : `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} to fix`}
      </h3>
      {problems.length === 0 ? (
        <p className='hint'>
          Every step is connected and every branch leads somewhere.
        </p>
      ) : (
        <ul className='problems'>
          {problems.map(p => (
            <li key={`${p.rule}-${p.message}`}>{p.message}</li>
          ))}
        </ul>
      )}
      <h3 className='subhead'>Try it</h3>
      <ul className='tips'>
        <li>
          Select a step to change its settings or make it fail in a test run.
        </li>
        <li>
          Drag from a step’s lower edge to another step to connect them. Lines
          that cannot carry what a step needs are refused with a reason.
        </li>
        <li>
          Press Run. Steps take real time, and approvals wait for you in the run
          log.
        </li>
      </ul>
    </section>
  );
}

/** The side panel. */
export function Inspector({
  stepTypes,
  workflow,
  problems,
  onClose,
}: {
  stepTypes: AutomationStepTypes;
  workflow: Workflow;
  problems: readonly RuleReport[];
  /** Given where the panel lies over the canvas: closes it. */
  onClose?: () => void;
}): React.JSX.Element {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  const step = node && stepTypes.typeOf(node) !== undefined ? node : undefined;
  return (
    <div className='side-inner' data-has-step={step ? true : undefined}>
      {onClose && step ? (
        <button
          type='button'
          className='icon-button close'
          aria-label='Close step settings'
          onClick={onClose}
        >
          <Icon name='cross' size={16} />
        </button>
      ) : null}
      {step ? (
        <StepForm key={step.id} stepTypes={stepTypes} node={step} />
      ) : (
        <Overview workflow={workflow} problems={problems} />
      )}
    </div>
  );
}
