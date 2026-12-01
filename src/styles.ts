import { CanvasTexture, Color } from 'three';
import {
  brickFacade,
  classicFacade,
  faubourgFacade,
  grandFacade,
  slateRoof,
  tileRoof,
  zincRoof,
} from './textures';

export type RoofKind = 'zinc' | 'slate' | 'tile';

/** One family of buildings: its facade, roof, proportions and colour palette. */
export interface BuildingStyle {
  name: string;
  weight: number; // how common it is
  facade: () => CanvasTexture;
  roof: RoofKind;
  height: [number, number]; // street to eave
  roofHeight: [number, number];
  roofInset: number; // how far the roof top steps in (fraction toward the centre)
  bayWidth: number; // one window column
  facadeTints: string[]; // multiplied over the facade texture
  roofTints: string[];
  chimneyTints: string[];
  firewall: string; // blank party walls
}

export const STYLES: BuildingStyle[] = [
  {
    name: 'classic',
    weight: 0.42,
    facade: classicFacade,
    roof: 'zinc',
    height: [3.4, 4.3],
    roofHeight: [0.8, 1.05],
    roofInset: 0.22,
    bayWidth: 1.3,
    // Limestone: cream, honey, cool grey, warm white.
    facadeTints: ['#ffffff', '#fbf1dc', '#f2ece6', '#f7e6cc', '#ebe8e2'],
    roofTints: ['#ffffff', '#e6ecf0', '#d8dde3'],
    chimneyTints: ['#d9c3a5', '#e3d4bd', '#c9b08f'],
    firewall: '#e4d8bf',
  },
  {
    name: 'faubourg-green',
    weight: 0.13,
    facade: () => faubourgFacade('#5d7a5a', '#6b2f2b'),
    roof: 'tile',
    height: [2.7, 3.2],
    roofHeight: [0.7, 0.9],
    roofInset: 0.36,
    bayWidth: 1.1,
    // Pastel plasters.
    facadeTints: ['#fff3d6', '#f8dfcf', '#eae4d6', '#e1e8e0', '#f6e6c0'],
    roofTints: ['#ffffff', '#f2dcd2', '#e4cfc3'],
    chimneyTints: ['#c98a6a', '#d9c3a5'],
    firewall: '#ece4d6',
  },
  {
    name: 'faubourg-blue',
    weight: 0.1,
    facade: () => faubourgFacade('#4f6f8f', '#2f4a5e'),
    roof: 'tile',
    height: [2.7, 3.2],
    roofHeight: [0.7, 0.9],
    roofInset: 0.36,
    bayWidth: 1.1,
    facadeTints: ['#fdf6e8', '#f3e7da', '#e8e8e0', '#fbe9d6'],
    roofTints: ['#ffffff', '#f0d8cb'],
    chimneyTints: ['#c98a6a', '#d9c3a5'],
    firewall: '#ece4d6',
  },
  {
    name: 'grand',
    weight: 0.2,
    facade: grandFacade,
    roof: 'slate',
    height: [4.1, 4.7],
    roofHeight: [0.9, 1.15],
    roofInset: 0.2,
    bayWidth: 1.45,
    facadeTints: ['#ffffff', '#f8eedb', '#efeae3'],
    roofTints: ['#ffffff', '#dfe3e8'],
    chimneyTints: ['#d9c3a5', '#e3d4bd'],
    firewall: '#e4d8bf',
  },
  {
    name: 'brick',
    weight: 0.15,
    facade: brickFacade,
    roof: 'slate',
    height: [3.2, 3.8],
    roofHeight: [1.25, 1.5], // steep Louis XIII roof
    roofInset: 0.27,
    bayWidth: 1.25,
    facadeTints: ['#ffffff', '#f4e6e0', '#ece2dc'],
    roofTints: ['#ffffff', '#d4d9df'],
    chimneyTints: ['#b8634a', '#a9553f'],
    firewall: '#a9553f',
  },
];

/** Colour of the flat top above each roof kind. */
export const ROOF_TOPS: Record<RoofKind, string> = {
  zinc: '#5f6c77',
  slate: '#46505b',
  tile: '#9b4f35',
};

export const ROOF_TEXTURES: Record<RoofKind, () => CanvasTexture> = {
  zinc: zincRoof,
  slate: slateRoof,
  tile: tileRoof,
};

export function pickStyle(rand: () => number): BuildingStyle {
  let r = rand() * STYLES.reduce((sum, s) => sum + s.weight, 0);
  for (const s of STYLES) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return STYLES[0];
}

export function pickTint(list: string[], rand: () => number): Color {
  return new Color(list[Math.floor(rand() * list.length)]);
}
