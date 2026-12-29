// world.js: Aethermoor as the game knows it: how big the map is, where the air thins out, and the names of its regions.
// How it looks is in src/look/ (the land and sea, the sky, the clouds, the light and the lens).
export { MAP, heightAt, kindAt } from '../look/land.js';
import { MAP } from '../look/land.js';

export const CLOUD_Y = 430, THINNING = 2400;

// The regions, a 12 x 8 grid over the map (names from the Magpie page)
const GRID = ['sssswwsppppp', 'sssswwhppppp', 'swwwwhhppppp', 'swwwwhhppkks', 'sggwwhhkkkks', 'sggwwfhkkkks', 'sswfffkkkkss', 'ssssssssssss'];
const NAMES = { s: 'The Open Sea', w: 'The Verdant Wilds', g: 'The Gloamwood', f: 'The Gloomfen', h: 'The Hearthsea', p: 'The Ironspire Peaks', k: 'The Sunscorch Wastes' };
export function regionAt(x, z) {
  const c = Math.floor((x / MAP.w + 0.5) * 12), r = Math.floor((z / MAP.h + 0.5) * 8);
  if (c < 0 || c > 11 || r < 0 || r > 7) return NAMES.s;
  return NAMES[GRID[r][c]];
}
