import type { SceneTransform } from '@drawsmith/core/svg';

// Fades every node the document tags as a draft. It changes the scene, so
// the viewer, an SVG string and a PNG all draw the node faded.
export const fadeDrafts: SceneTransform = (scene, { doc }) => {
  const drafts = new Set(
    doc.nodes.filter(node => node.meta?.draft === true).map(node => node.id)
  );
  return {
    ...scene,
    items: scene.items.map(item =>
      item.kind === 'node' && item.id !== undefined && drafts.has(item.id)
        ? { ...item, opacity: 0.4 }
        : item
    ),
  };
};

// renderDiagram(source, { transformScene: fadeDrafts })
// <Diagram doc={doc} transformScene={fadeDrafts} />
