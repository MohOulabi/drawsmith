// The built-in icons: the name a document uses, and the library icon drawn
// for it. These are the names documents have always used, so documents
// written for earlier editors keep their icons. Lucide is the default for
// its even line style; Phosphor (regular weight) fills the few places
// Lucide has nothing close.
import type { IconLibraryName } from '../src/types.ts';

export interface CatalogEntry {
  name: string;
  library: IconLibraryName;
  original: string;
}

function lucide(name: string, original = name): CatalogEntry {
  return { name, library: 'lucide', original };
}

function phosphor(name: string, original = name): CatalogEntry {
  return { name, library: 'phosphor', original };
}

export const CATALOG: CatalogEntry[] = [
  // Cloud and infrastructure
  lucide('server'),
  lucide('cloud'),
  lucide('container'),
  lucide('cluster', 'boxes'),
  lucide('loadbalancer', 'split'),
  lucide('service', 'server-cog'),
  lucide('api', 'code-xml'),
  lucide('bolt', 'zap'),
  lucide('cpu'),
  lucide('network'),
  lucide('router'),
  lucide('switch', 'ethernet-port'),
  lucide('globe'),
  // Data and storage
  lucide('database'),
  lucide('storage', 'hard-drive'),
  lucide('queue', 'columns-3'),
  lucide('folder'),
  lucide('file'),
  lucide('package'),
  // Devices and the web
  lucide('desktop', 'monitor'),
  lucide('laptop'),
  lucide('mobile', 'smartphone'),
  lucide('tablet'),
  lucide('browser', 'app-window'),
  lucide('printer'),
  lucide('wifi'),
  lucide('camera', 'cctv'),
  // People and roles
  lucide('user'),
  lucide('users'),
  phosphor('actor', 'person-simple'),
  lucide('robot', 'bot'),
  lucide('badge', 'id-card'),
  lucide('building'),
  // Security
  lucide('lock'),
  lucide('key', 'key-round'),
  lucide('shield'),
  lucide('firewall', 'brick-wall-fire'),
  phosphor('certificate'),
  lucide('eye'),
  // Messaging
  lucide('mail'),
  lucide('chat', 'message-square'),
  lucide('broadcast', 'radio-tower'),
  lucide('bell'),
  lucide('link'),
  lucide('sync', 'refresh-cw'),
  // Development
  lucide('branch', 'git-branch'),
  lucide('terminal'),
  lucide('rocket'),
  lucide('gear', 'settings'),
  lucide('bug'),
  // General
  lucide('chart', 'chart-column'),
  lucide('clock'),
  lucide('calendar'),
  lucide('warning', 'triangle-exclamation-point'),
  lucide('search'),
  lucide('filter', 'funnel'),
  lucide('card', 'credit-card'),
  lucide('cart', 'shopping-cart'),
  lucide('pin', 'map-pin'),
  lucide('bulb', 'lightbulb'),
];

/** The export name of a built-in icon: `server` is `serverIcon`. */
export function exportName(name: string): string {
  return `${name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())}Icon`;
}
