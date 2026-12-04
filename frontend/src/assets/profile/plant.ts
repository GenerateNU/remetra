/**
 * The garden plant at each growth stage, built from the Figma "Plant / Hero" parts.
 *
 * Figma only has the full-grown plant, so earlier stages show fewer of its parts: the stem is cut
 * off at a lower height and only the leaves below that height are drawn. Stage 0 is a seed (the one
 * shape not taken from Figma). The flower only opens once Remetra has an insight.
 */
import type { PlantStage } from '../../utils/gardenStats';
import { plantHero } from './markup';

const WIDTH = 223.2;
const HEIGHT = 285.2;

function piece(pattern: RegExp): string {
  const match = plantHero.match(pattern);
  if (!match) throw new Error(`Plant SVG is missing ${pattern}`);
  return match[0];
}

const group = (id: string) => piece(new RegExp(`<g id="${id}">[\\s\\S]*?</g>`));

const svgOpen = piece(/<svg[^>]*>/);
const defs = piece(/<defs>[\s\S]*<\/defs>/);
const ground = piece(/<ellipse id="Ground"[^>]*\/>/) + group('Horizon');
const stem = group('Stem');
const leaves = [
  group('Leaf') + group('Vein'),
  group('Leaf_2') + group('Vein_2'),
  group('Leaf_3') + group('Vein_3'),
  group('Leaf_4') + group('Vein_4'),
];
const sepals = group('Sepals');
const bud = group('Bud');

// Seed resting in the soil, in the stem's brown
const seed =
  '<ellipse cx="112.6" cy="253.2" rx="9" ry="6" transform="rotate(-18 112.6 253.2)" fill="#92472A"/>' +
  '<ellipse cx="110.4" cy="251.4" rx="3.4" ry="1.6" transform="rotate(-18 110.4 251.4)" fill="#B8624F" opacity="0.8"/>';

// Where the stem is cut off (SVG y; smaller is taller) and how many leaves show, for stages 1–4
const STEM_TOP = [0, 165, 140, 106, 0];
const LEAF_COUNT = [0, 1, 2, 3, 4];

/** SVG markup for the plant at `stage`, with the flower open when `bloomed`. */
export function plantSvg(stage: PlantStage, bloomed: boolean): string {
  let body: string;
  if (stage === 0) {
    body = ground + seed;
  } else {
    const top = STEM_TOP[stage];
    const clippedStem = `<g clip-path="url(#stem-clip)">${stem}</g>`;
    const topParts = stage === 4 ? sepals + (bloomed ? bud : '') : '';
    body = ground + clippedStem + leaves.slice(0, LEAF_COUNT[stage]).join('') + topParts;
    const clip = `<clipPath id="stem-clip"><rect x="0" y="${top}" width="${WIDTH}" height="${HEIGHT - top}"/></clipPath>`;
    return `${svgOpen}${body}${defs.replace('</defs>', `${clip}</defs>`)}</svg>`;
  }
  return `${svgOpen}${body}${defs}</svg>`;
}

export const PLANT_WIDTH = WIDTH;
export const PLANT_HEIGHT = HEIGHT;
