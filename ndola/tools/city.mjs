// The city for programs that run without a page.
import { readFileSync } from 'node:fs';
import { openMap } from '../web/map.js';

const read = (name) => readFileSync(new URL(`../web/${name}`, import.meta.url));
export const map = openMap(JSON.parse(read('map.json')), JSON.parse(read('city.json')));
export const wasm = () => read('sim.wasm');
