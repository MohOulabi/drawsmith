import type { LabelsInput, StepWords } from '@drawsmith/react/edit';

// [!note Spanish has its own plural forms, so the browser's rules pick the word.]
const plural = new Intl.PluralRules('es');

function count(n: number, one: string, other: string): string {
  return `${n} ${plural.select(n) === 'one' ? one : other}`;
}

function what(w: StepWords): string {
  return w.name || count(w.count, 'elemento', 'elementos');
}

// [!mark words:26] [!note Any part of the dictionary. Every key you leave out stays English.]
export const SPANISH: LabelsInput = {
  canvas: 'Editor del diagrama',
  // [!note Words with a number in them are functions.]
  selection: c => {
    const parts = [
      c.nodes ? count(c.nodes, 'etapa', 'etapas') : '',
      c.edges ? count(c.edges, 'línea', 'líneas') : '',
    ].filter(Boolean);
    return parts.length > 0
      ? `Seleccionado: ${parts.join(' y ')}`
      : 'Nada seleccionado';
  },
  tools: {
    select: 'Seleccionar',
    pan: 'Mover la vista',
    text: 'Texto',
    connect: 'Conectar',
    connectMany: 'Conectar varios',
  },
  commands: { duplicate: 'Duplicar', deleteElements: 'Eliminar' },
  steps: {
    moveBy: w => `Movido: ${what(w)}`,
    duplicate: w => `Duplicado: ${what(w)}`,
    deleteElements: w => `Eliminado: ${what(w)}`,
  },
  stepUnnamed: 'Editado',
};
