// Authentic origin, formation, or discovery dates for planets, Sun, moons, and missions.
export const BODY_ORIGIN: Record<string, string> = {
  sun: 'Formed ~4.6 billion years ago from a collapsing interstellar cloud of hydrogen and helium.',
  mercury: 'Known since antiquity (recorded ~14th century BCE); mapped up close by Mariner 10 (1974).',
  venus: 'Observed since prehistoric times; first confirmed planetary flyby by Mariner 2 in 1962.',
  earth: 'Accreted ~4.54 billion years ago; oceans formed within the first few hundred million years.',
  mars: 'Tracked since antiquity; first close-up images returned by Mariner 4 in 1965.',
  jupiter: 'Formed ~4.5 billion years ago; first planet to coalesce in the early Solar System.',
  saturn: 'Known since antiquity; icy rings first observed telescopically by Galileo Galilei in 1610.',
  uranus: 'Discovered in 1781 by William Herschel—the first planet found with a telescope.',
  neptune: 'Discovered in 1846 via mathematical prediction by Urbain Le Verrier & Johann Galle.',
};

export const MOON_ORIGIN: Record<string, string> = {
  moon: 'Formed ~4.5 billion years ago from debris after a Mars-sized body (Theia) struck young Earth.',
  phobos: 'Discovered in August 1877 by Asaph Hall at the U.S. Naval Observatory.',
  deimos: 'Discovered in August 1877 by Asaph Hall, just six days before Phobos.',
  io: 'Discovered in January 1610 by Galileo Galilei (Galilean moon).',
  europa: 'Discovered in January 1610 by Galileo Galilei (Galilean moon).',
  ganymede: 'Discovered in January 1610 by Galileo Galilei—first moon found beyond Earth.',
  callisto: 'Discovered in January 1610 by Galileo Galilei (Galilean moon).',
  titan: 'Discovered in March 1655 by Christiaan Huygens; surface revealed by Huygens probe (2005).',
  enceladus: 'Discovered in August 1789 by William Herschel; ocean plumes found by Cassini (2005).',
  titania: 'Discovered in January 1787 by William Herschel, six years after Uranus itself.',
  triton: 'Discovered in October 1846 by William Lassell, just 17 days after Neptune.',
};

export function extractAsteroidDiscovery(designationOrName: string, fallback: string): string {
  const match = designationOrName.match(/\b(19\d{2}|20\d{2})\b/);
  if (match) {
    return `Cataloged in ${match[1]} by automated near-Earth sky surveys (${fallback}).`;
  }
  return `Tracked in ${fallback}; ancient leftover fragment from the Solar System's ~4.6B-year formation.`;
}
