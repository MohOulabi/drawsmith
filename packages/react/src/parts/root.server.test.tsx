// @vitest-environment node
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  useCommand,
  useDiagram,
  useHistory,
  useLayers,
  useNode,
  useSelection,
  useStyle,
} from '../hooks';
import { row } from '../hooks/test-root';
import { Root } from './root';

function Summary() {
  const { doc, version } = useDiagram();
  const node = useNode('n1');
  const { ids } = useSelection();
  const { canUndo } = useHistory();
  const { items } = useLayers();
  const { values } = useStyle();
  const group = useCommand('group');
  return (
    <p>
      {`${doc.nodes.length} ${version} ${node?.label} [${ids.join(',')}] ${canUndo} ${items.length} ${String(values.fill)} ${group.enabled}`}
    </p>
  );
}

// No DOM here: a server renders the first state and nothing else.
describe('Root on a server', () => {
  it('renders the hooks over the first document', () => {
    const html = renderToString(
      <Root defaultDoc={row(3)}>
        <Summary />
      </Root>
    );
    expect(html).toBe('<p>3 0 Node 1 [] false 3 undefined false</p>');
  });

  it('renders a controlled document', () => {
    const html = renderToString(
      <Root doc={row(2)}>
        <Summary />
      </Root>
    );
    expect(html).toContain('<p>2 0 Node 1 []');
  });

  it('subscribes to nothing and changes nothing', () => {
    const store = createDiagramStore({ doc: row(2) });
    const subscribe = vi.spyOn(store, 'subscribe');
    const onOps = vi.spyOn(store, 'onOps');
    const load = vi.spyOn(store, 'load');
    renderToString(
      <Root store={store} doc={row(5)} onOps={() => {}}>
        <Summary />
      </Root>
    );
    expect(onOps).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    // useSyncExternalStore does not subscribe on a server.
    expect(subscribe).not.toHaveBeenCalled();
    expect(store.getState().version).toBe(0);
  });
});
