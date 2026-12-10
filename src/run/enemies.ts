// Obstacle / enemy archetypes. Values are base values that get scaled by layer.

export type Behaviour = 'drift' | 'dive' | 'float' | 'fall' | 'orbit' | 'shooter' | 'ghost';

export interface EnemyDef {
  id: string;
  name: string;
  hp: number;
  r: number;
  dmg: number;
  reward: number;
  speed: [number, number]; // horizontal speed range
  vy: [number, number]; // own vertical speed range (negative = falling toward the ship)
  behaviour: Behaviour;
  big?: boolean;
  fireRate?: number;
}

export const ENEMIES: Record<string, EnemyDef> = {
  bird: { id: 'bird', name: 'Vogelschwarm', hp: 4, r: 14, dmg: 4, reward: 2, speed: [40, 120], vy: [-10, 10], behaviour: 'drift' },
  balloon: { id: 'balloon', name: 'Ballon', hp: 6, r: 18, dmg: 3, reward: 3, speed: [-15, 15], vy: [10, 25], behaviour: 'float' },
  drone: { id: 'drone', name: 'Drohne', hp: 10, r: 15, dmg: 6, reward: 5, speed: [30, 80], vy: [-20, 0], behaviour: 'dive' },
  plane: { id: 'plane', name: 'Propellerflieger', hp: 22, r: 26, dmg: 10, reward: 9, speed: [90, 160], vy: [0, 0], behaviour: 'drift' },
  weather: { id: 'weather', name: 'Wetterballon', hp: 14, r: 22, dmg: 5, reward: 7, speed: [-10, 10], vy: [15, 30], behaviour: 'float' },
  jet: { id: 'jet', name: 'Düsenjet', hp: 30, r: 26, dmg: 14, reward: 13, speed: [220, 320], vy: [0, 0], behaviour: 'drift' },
  meteor: { id: 'meteor', name: 'Meteor', hp: 26, r: 18, dmg: 14, reward: 12, speed: [-60, 60], vy: [-180, -90], behaviour: 'fall' },
  mine: { id: 'mine', name: 'Raummine', hp: 18, r: 14, dmg: 22, reward: 11, speed: [-10, 10], vy: [0, 0], behaviour: 'dive' },
  satellite: { id: 'satellite', name: 'Satellit', hp: 40, r: 24, dmg: 12, reward: 18, speed: [40, 90], vy: [-5, 5], behaviour: 'orbit' },
  junk: { id: 'junk', name: 'Weltraumschrott', hp: 16, r: 12, dmg: 8, reward: 8, speed: [-80, 80], vy: [-40, 10], behaviour: 'drift' },
  station: { id: 'station', name: 'Raumstation', hp: 400, r: 60, dmg: 40, reward: 220, speed: [10, 25], vy: [0, 0], behaviour: 'shooter', big: true, fireRate: 1.2 },
  asteroid: { id: 'asteroid', name: 'Asteroid', hp: 45, r: 22, dmg: 16, reward: 16, speed: [-50, 50], vy: [-80, -20], behaviour: 'fall' },
  bigrock: { id: 'bigrock', name: 'Riesenfels', hp: 320, r: 55, dmg: 45, reward: 160, speed: [-20, 20], vy: [-40, -10], behaviour: 'fall', big: true },
  drone2: { id: 'drone2', name: 'Kampfdrohne', hp: 35, r: 16, dmg: 10, reward: 20, speed: [50, 110], vy: [-10, 10], behaviour: 'shooter', fireRate: 0.6 },
  voidling: { id: 'voidling', name: 'Leerling', hp: 60, r: 20, dmg: 18, reward: 30, speed: [30, 90], vy: [-30, 0], behaviour: 'dive' },
  eye: { id: 'eye', name: 'Das Auge', hp: 900, r: 50, dmg: 50, reward: 600, speed: [15, 30], vy: [0, 0], behaviour: 'shooter', big: true, fireRate: 1.6 },
  ghost: { id: 'ghost', name: 'Geisterschiff', hp: 150, r: 26, dmg: 0, reward: 500, speed: [120, 180], vy: [20, 40], behaviour: 'ghost' },
};
