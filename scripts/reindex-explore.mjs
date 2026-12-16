import { rebuild } from './search-rebuild.mjs';
// Cars and members. Posts are no longer indexed (December 2026).
await rebuild(['car', 'profile']);
