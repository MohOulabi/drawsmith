/*
 * What every drawing of the map is given: its shapes, its icons, its
 * theme and the monospace set its second lines are measured in. The view
 * and the layouts made ahead of a switch take the same values, so a card
 * is the same size in both.
 */

import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import {
  apiIcon,
  badgeIcon,
  bellIcon,
  boltIcon,
  branchIcon,
  broadcastIcon,
  buildingIcon,
  bulbIcon,
  calendarIcon,
  cardIcon,
  cartIcon,
  chartIcon,
  chatIcon,
  cloudIcon,
  cpuIcon,
  createIconSet,
  databaseIcon,
  fileIcon,
  filterIcon,
  globeIcon,
  keyIcon,
  loadbalancerIcon,
  lockIcon,
  mailIcon,
  mobileIcon,
  packageIcon,
  queueIcon,
  robotIcon,
  rocketIcon,
  routerIcon,
  searchIcon,
  shieldIcon,
  storageIcon,
  syncIcon,
} from '@drawsmith/icons';
import { ATLAS_LAYOUT } from './layout';
import { SHAPES } from './shapes';
import { MAP_THEME } from './theme';

export const ICONS = createIconSet([
  apiIcon,
  badgeIcon,
  bellIcon,
  boltIcon,
  branchIcon,
  broadcastIcon,
  buildingIcon,
  bulbIcon,
  calendarIcon,
  cardIcon,
  cartIcon,
  chartIcon,
  chatIcon,
  cloudIcon,
  cpuIcon,
  databaseIcon,
  fileIcon,
  filterIcon,
  globeIcon,
  keyIcon,
  loadbalancerIcon,
  lockIcon,
  mailIcon,
  mobileIcon,
  packageIcon,
  queueIcon,
  robotIcon,
  rocketIcon,
  routerIcon,
  searchIcon,
  shieldIcon,
  storageIcon,
  syncIcon,
]);

/** The drawing options, one object for the life of the page. */
export const DRAWING = {
  shapes: SHAPES,
  layouts: [ATLAS_LAYOUT],
  icons: ICONS,
  theme: MAP_THEME,
  fontSet: MONO_FONT_SET,
} as const;
