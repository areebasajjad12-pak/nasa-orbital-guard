export interface ExoplanetSystem {
  id: string;
  name: string;
  hostStar: string;
  starColor: string;
  planetColor: string;
  statusLabel: string;
  statusTone: 'safe' | 'hazard' | 'amber' | 'neutral';
  distanceLy: string;
  discovery: string;
  orbitalPeriod: string;
  whatIsIt: string;
  doingNow: string;
  nasaQuery: string;
  matchToken: string;
  position: [number, number, number];
}

// Curated real systems from the NASA Exoplanet Archive (exoplanetarchive.ipac.caltech.edu).
// Placed at scaled galactic distances outside the Solar System's Kuiper Belt (r > 180).
export const EXOPLANET_SYSTEMS: ExoplanetSystem[] = [
  {
    id: 'proxima-b',
    name: 'Proxima Centauri b',
    hostStar: 'Proxima Centauri (Red Dwarf)',
    starColor: '#ff966b',
    planetColor: '#d99e7e',
    statusLabel: 'Habitable Zone',
    statusTone: 'safe',
    distanceLy: '4.24 ly',
    discovery: '2016 · Radial Velocity (ESO HARPS / La Silla)',
    orbitalPeriod: '11.2 Earth days',
    whatIsIt:
      'Closest known exoplanet to Earth—a rocky world roughly 1.07× Earth’s mass orbiting the Sun’s nearest neighboring star.',
    doingNow:
      '4.24 light-years away · Completing a tight 11.2-day orbit inside its red dwarf’s habitable zone.',
    nasaQuery: 'Proxima Centauri b exoplanet NASA',
    matchToken: 'proxima',
    position: [205, 16, -65],
  },
  {
    id: 'trappist-1',
    name: 'TRAPPIST-1',
    hostStar: 'TRAPPIST-1 (Ultracool Dwarf)',
    starColor: '#ff6f59',
    planetColor: '#c9a68b',
    statusLabel: '7 Earth-Size Worlds',
    statusTone: 'safe',
    distanceLy: '40.66 ly',
    discovery: '2017 · Transit Method (TRAPPIST & NASA Spitzer Space Telescope)',
    orbitalPeriod: '1.5 to 18.8 days',
    whatIsIt:
      'Compact family of seven temperate rocky worlds packed closer to their cool red star than Mercury is to our Sun, with three in the habitable zone.',
    doingNow:
      '40.66 light-years away · Resonant chain of 7 planets orbiting in orbital harmony; studied by JWST.',
    nasaQuery: 'TRAPPIST-1 planets NASA Spitzer',
    matchToken: 'trappist',
    position: [-190, 28, 130],
  },
  {
    id: '55-cancri-e',
    name: '55 Cancri e',
    hostStar: 'Copernicus (55 Cancri A)',
    starColor: '#ffe09c',
    planetColor: '#ff7b47',
    statusLabel: 'Lava World',
    statusTone: 'hazard',
    distanceLy: '41.0 ly',
    discovery: '2004 · Radial Velocity (McDonald Observatory)',
    orbitalPeriod: '17.7 hours',
    whatIsIt:
      'Scorching super-Earth orbiting perilously close to its Sun-like host star—likely covered in global magma oceans and silicate clouds.',
    doingNow:
      '41.0 light-years away · Racing around its star every 17.7 hours at dayside temperatures near 2,400 °C.',
    nasaQuery: '55 Cancri e lava planet NASA',
    matchToken: 'cancri',
    position: [130, -24, 240],
  },
  {
    id: 'hd-189733-b',
    name: 'HD 189733 b',
    hostStar: 'HD 189733 (Orange Dwarf)',
    starColor: '#ffb573',
    planetColor: '#4a90ff',
    statusLabel: 'Glass-Rain Giant',
    statusTone: 'amber',
    distanceLy: '64.5 ly',
    discovery: '2005 · Transit Method (Haute-Provence Observatory)',
    orbitalPeriod: '2.2 days',
    whatIsIt:
      'Deep cobalt-blue gas giant famous for supersonic 8,700 km/h winds that whip molten silicate particles sideways—literally raining glass.',
    doingNow:
      '64.5 light-years away · Tidally locked hot Jupiter whipping around its star every 2.2 days.',
    nasaQuery: 'HD 189733 b blue exoplanet NASA',
    matchToken: '189733',
    position: [-255, -20, -90],
  },
  {
    id: 'k2-18b',
    name: 'K2-18b',
    hostStar: 'K2-18 (Red Dwarf)',
    starColor: '#ff9066',
    planetColor: '#66b8e8',
    statusLabel: 'Hycean Candidate',
    statusTone: 'safe',
    distanceLy: '124 ly',
    discovery: '2015 · Transit Method (NASA Kepler K2 Mission)',
    orbitalPeriod: '32.9 days',
    whatIsIt:
      'Sub-Neptune world ~8.6× Earth’s mass where JWST detected methane and carbon dioxide in a hydrogen-rich atmosphere.',
    doingNow:
      '124 light-years away · Orbiting within its star’s habitable zone every 32.9 days; active JWST target.',
    nasaQuery: 'K2-18b exoplanet NASA Webb',
    matchToken: 'k2-18',
    position: [265, 42, 165],
  },
  {
    id: 'kepler-186f',
    name: 'Kepler-186f',
    hostStar: 'Kepler-186 (Red Dwarf)',
    starColor: '#ff8559',
    planetColor: '#c78868',
    statusLabel: 'Habitable Zone',
    statusTone: 'safe',
    distanceLy: '582 ly',
    discovery: '2014 · Transit Method (NASA Kepler Space Telescope)',
    orbitalPeriod: '129.9 days',
    whatIsIt:
      'Historic first validated Earth-sized planet discovered inside another star’s habitable zone, orbiting on the outer cool edge.',
    doingNow:
      '582 light-years away · Completing one gentle orbit every 129.9 days under a dim orange sky.',
    nasaQuery: 'Kepler-186f exoplanet NASA',
    matchToken: '186f',
    position: [-65, 34, -295],
  },
];

export const EXOPLANET_BY_ID: Record<string, ExoplanetSystem> = Object.fromEntries(
  EXOPLANET_SYSTEMS.map((sys) => [sys.id, sys])
);
