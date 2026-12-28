export interface NasaImageResult {
  url: string;
  title: string;
  caption: string;
  credit: string;
  nasaId: string;
}

export interface NasaPhotoRequest {
  cacheKey: string;
  kind: 'planet' | 'moon' | 'spacecraft' | 'asteroid' | 'planetary-asteroid' | 'exoplanet';
  id: string;
  name: string;
}

// Tightened queries aimed at actual surface/orbital photography and spacecraft views.
const CURATED_QUERIES: Record<string, { query: string; matchToken?: string }> = {
  // Planets & Sun
  'planet:sun': { query: 'SDO Sun solar ultraviolet', matchToken: 'sun' },
  'planet:mercury': { query: 'MESSENGER Mercury crater', matchToken: 'mercury' },
  'planet:venus': { query: 'Venus Magellan radar global', matchToken: 'venus' },
  'planet:earth': { query: 'Blue Marble Earth', matchToken: 'earth' },
  'planet:mars': { query: 'Mars Viking orbiter', matchToken: 'mars' },
  'planet:jupiter': { query: 'Jupiter Juno spacecraft', matchToken: 'jupiter' },
  'planet:saturn': { query: 'Saturn Cassini spacecraft', matchToken: 'saturn' },
  'planet:uranus': { query: 'Uranus Voyager 2', matchToken: 'uranus' },
  'planet:neptune': { query: 'Neptune Voyager 2', matchToken: 'neptune' },

  // Major Moons
  'moon:moon': { query: 'Lunar Reconnaissance Orbiter Moon surface', matchToken: 'moon' },
  'moon:phobos': { query: 'Phobos Mars Reconnaissance Orbiter', matchToken: 'phobos' },
  'moon:deimos': { query: 'Deimos moon Mars Viking', matchToken: 'deimos' },
  'moon:io': { query: 'Io moon Jupiter Galileo Juno', matchToken: 'io' },
  'moon:europa': { query: 'Europa moon Galileo Juno surface', matchToken: 'europa' },
  'moon:ganymede': { query: 'Ganymede moon Galileo Juno', matchToken: 'ganymede' },
  'moon:callisto': { query: 'Callisto moon Galileo crater', matchToken: 'callisto' },
  'moon:titan': { query: 'Titan moon Cassini haze', matchToken: 'titan' },
  'moon:enceladus': { query: 'Enceladus moon Cassini plume', matchToken: 'enceladus' },
  'moon:titania': { query: 'Titania moon Voyager 2', matchToken: 'titania' },
  'moon:triton': { query: 'Triton moon Voyager 2', matchToken: 'triton' },

  // Spacecraft
  'spacecraft:iss': { query: 'International Space Station Earth orbit', matchToken: 'space station' },
  'spacecraft:hubble': { query: 'Hubble Space Telescope servicing orbit', matchToken: 'hubble' },
  'spacecraft:jwst': { query: 'James Webb Space Telescope sunshield mirror', matchToken: 'webb' },
  'spacecraft:voyager1': { query: 'Voyager spacecraft assembly JPL', matchToken: 'voyager' },
  'spacecraft:voyager2': { query: 'Voyager 2 Neptune Uranus', matchToken: 'voyager' },
  'spacecraft:juno': { query: 'Juno spacecraft Jupiter orbit', matchToken: 'juno' },
  'spacecraft:europaclipper': { query: 'Europa Clipper spacecraft cleanroom', matchToken: 'europa clipper' },
  'spacecraft:mro': { query: 'Mars Reconnaissance Orbiter spacecraft', matchToken: 'reconnaissance orbiter' },
  'spacecraft:maven': { query: 'MAVEN spacecraft Mars', matchToken: 'maven' },
  'spacecraft:cassini': { query: 'Cassini spacecraft Saturn cleanroom', matchToken: 'cassini' },
  'spacecraft:bepicolombo': { query: 'BepiColombo Mercury spacecraft', matchToken: 'bepicolombo' },

  // Famous Exoplanet Systems (NASA Exoplanet Archive / artist concepts)
  'exoplanet:proxima-b': { query: 'Proxima Centauri', matchToken: 'centauri' },
  'exoplanet:trappist-1': { query: 'TRAPPIST-1 planets NASA Spitzer', matchToken: 'trappist' },
  'exoplanet:55-cancri-e': { query: '55 Cancri e lava planet NASA', matchToken: 'cancri' },
  'exoplanet:hd-189733-b': { query: 'HD 189733', matchToken: '189733' },
  'exoplanet:k2-18b': { query: 'K2-18b exoplanet', matchToken: 'k2-18' },
  'exoplanet:kepler-186f': { query: 'Kepler-186f', matchToken: '186f' },
};

// Strict title blacklist for non-astronomy event/crowd/venue photos.
const EXCLUDED_TITLE_RE =
  /\b(monument|projection|crowd|event|museum|ceremony|exhibit|parade|gala|portrait|conference|celebration|ribbon|auditorium|stage|anniversary|press|speaker|visitor|lobby|statue|plaque|logo|patch|banner|poster|concert|lecture|panel|audience|festival|screening|groundbreaking|reception|award|dinner|ribbon-cutting|selfie|ksc-\d+)\b/i;

// Event/crowd blacklist for descriptions (avoids falsely rejecting archival Blue Marble
// photos that mention "anniversary" in historical context).
const EXCLUDED_DESC_RE =
  /\b(monument|projection|crowd|ceremony|parade|gala|conference|ribbon-cutting|auditorium|concert|lecture|audience|festival|screening|reception|selfie)\b/i;

const FAMOUS_ASTEROID_TOKENS = [
  'bennu',
  'ryugu',
  'eros',
  'apophis',
  'vesta',
  'ceres',
  'itokawa',
  'didymos',
  'dimorphos',
  'psyche',
  'ida',
  'dactyl',
  'gaspra',
  'mathilde',
  'lutetia',
  'steins',
  'toutatis',
  'arrokoth',
  'halley',
  'hartley',
  'tempel',
  'wild',
];

const PROVISIONAL_DESIGNATION_RE = /^\(?\s*\d{4}\s+[A-Z]{1,2}\d*\s*\)?$/i;

const galleryCache = new Map<string, NasaImageResult[]>();
const galleryInflight = new Map<string, Promise<NasaImageResult[]>>();

function trimCaption(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? cleaned;
  return firstSentence.length > 98 ? `${firstSentence.slice(0, 95).trimEnd()}…` : firstSentence;
}

function resolveAsteroidQuery(name: string): { query: string; matchToken: string } | null {
  const stripped = name.replace(/[()]/g, '').trim();
  const lower = stripped.toLowerCase();

  const famous = FAMOUS_ASTEROID_TOKENS.find((tok) => lower.includes(tok));
  if (famous) {
    return { query: `${famous} asteroid surface NASA`, matchToken: famous };
  }

  if (PROVISIONAL_DESIGNATION_RE.test(stripped)) {
    return null;
  }

  const namedMatch = stripped.match(/^\d+\s+([A-Za-z][A-Za-z-]{3,})$/);
  if (namedMatch) {
    const token = namedMatch[1].toLowerCase();
    return { query: `${namedMatch[1]} asteroid`, matchToken: token };
  }

  return null;
}

export function getCachedNasaGallery(cacheKey: string): NasaImageResult[] | undefined {
  return galleryCache.get(cacheKey);
}

export function getCachedNasaImage(cacheKey: string): NasaImageResult | null | undefined {
  const list = galleryCache.get(cacheKey);
  if (list === undefined) return undefined;
  return list[0] ?? null;
}

export async function fetchNasaGallery(
  req: NasaPhotoRequest,
  limit = 3
): Promise<NasaImageResult[]> {
  const cacheKey = `${req.cacheKey}:n${limit}`;
  if (galleryCache.has(cacheKey)) {
    return galleryCache.get(cacheKey)!;
  }
  if (galleryInflight.has(cacheKey)) {
    return galleryInflight.get(cacheKey)!;
  }

  const lookup =
    CURATED_QUERIES[`${req.kind}:${req.id}`] ??
    (req.kind === 'asteroid' || req.kind === 'planetary-asteroid'
      ? resolveAsteroidQuery(req.name)
      : { query: `${req.name} NASA`, matchToken: req.name.toLowerCase() });

  if (!lookup) {
    galleryCache.set(cacheKey, []);
    galleryCache.set(req.cacheKey, []);
    return [];
  }

  const task = (async (): Promise<NasaImageResult[]> => {
    try {
      const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(
        lookup.query
      )}&media_type=image`;
      const response = await fetch(url);
      if (!response.ok) {
        galleryCache.set(cacheKey, []);
        return [];
      }

      const payload = (await response.json()) as {
        collection?: {
          items?: Array<{
            data?: Array<{
              nasa_id?: string;
              title?: string;
              description?: string;
              center?: string;
            }>;
            links?: Array<{ href?: string; rel?: string; render?: string }>;
          }>;
        };
      };

      const items = payload.collection?.items ?? [];
      const token = lookup.matchToken?.toLowerCase() ?? '';
      const results: NasaImageResult[] = [];
      const seenUrls = new Set<string>();

      for (const item of items) {
        if (results.length >= limit) break;
        const meta = item.data?.[0];
        const link = item.links?.find((l) => l.href && (!l.render || l.render === 'image'));
        if (!meta || !link?.href || seenUrls.has(link.href)) continue;

        const titleRaw = (meta.title ?? '').trim();
        const descRaw = (meta.description ?? '').trim();
        const haystack = `${titleRaw} ${descRaw}`.toLowerCase();
        // Reject irrelevant event, crowd, projection, poster, or monument photos.
        if (EXCLUDED_TITLE_RE.test(titleRaw) || EXCLUDED_DESC_RE.test(descRaw)) continue;
        if (token && !haystack.includes(token)) continue;

        const title = titleRaw || req.name;
        const creditParts = ['NASA'];
        if (meta.center && !meta.center.toUpperCase().includes('NASA')) {
          creditParts.push(meta.center);
        }

        seenUrls.add(link.href);
        results.push({
          url: link.href,
          title,
          caption: trimCaption(title || meta.description || req.name),
          credit: creditParts.join(' · '),
          nasaId: meta.nasa_id ?? '',
        });
      }

      galleryCache.set(cacheKey, results);
      if (!galleryCache.has(req.cacheKey)) {
        galleryCache.set(req.cacheKey, results);
      }
      return results;
    } catch {
      galleryCache.set(cacheKey, []);
      return [];
    } finally {
      galleryInflight.delete(cacheKey);
    }
  })();

  galleryInflight.set(cacheKey, task);
  return task;
}

export async function fetchNasaImage(req: NasaPhotoRequest): Promise<NasaImageResult | null> {
  const results = await fetchNasaGallery(req, 1);
  return results[0] ?? null;
}
