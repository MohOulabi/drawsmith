import type { Pack } from '@drawsmith/core/svg';
import { roadmap } from './roadmap';

/** The roadmap as one pack: what an app, a server and the command line
 *  are given so they all draw and check roadmaps alike. The kind brings
 *  its own shape, so the pack needs nothing else. */
const pack: Pack = { kinds: [roadmap] };

export default pack;
