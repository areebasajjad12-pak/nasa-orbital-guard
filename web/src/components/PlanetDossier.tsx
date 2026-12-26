import { useEffect, useState } from 'react';
import { Crosshair, Radar, X } from 'lucide-react';
import { MAJOR_MOONS, SPACECRAFT_LIST } from '../data/catalog';
import type { CelestialBodyData } from '../data/solarSystem';
import {
  fetchNasaGallery,
  getCachedNasaGallery,
  type NasaImageResult,
} from '../services/nasaImages';
import type { Asteroid, PlanetaryAsteroid } from '../types';

type DossierTab = 'overview' | 'gallery' | 'moons' | 'missions' | 'asteroids';

interface PlanetDossierProps {
  body: CelestialBodyData;
  showMagneticHighlight: boolean;
  earthAsteroids: Asteroid[];
  planetaryAsteroids: PlanetaryAsteroid[];
  onClose: () => void;
  onSelectMoon: (id: string) => void;
  onSelectCraft: (id: string) => void;
  onSelectAsteroid: (neo: Asteroid) => void;
  onSelectPlanetaryAsteroid: (neo: PlanetaryAsteroid) => void;
  onOpenEarthDefense: () => void;
}

export function PlanetDossier({
  body,
  showMagneticHighlight,
  earthAsteroids,
  planetaryAsteroids,
  onClose,
  onSelectMoon,
  onSelectCraft,
  onSelectAsteroid,
  onSelectPlanetaryAsteroid,
  onOpenEarthDefense,
}: PlanetDossierProps) {
  const [tab, setTab] = useState<DossierTab>('overview');
  const galleryCacheKey = `planet:${body.id}:n3`;
  const [galleryState, setGalleryState] = useState<{
    key: string;
    loading: boolean;
    items: NasaImageResult[];
    failedUrls: Record<string, boolean>;
  }>({
    key: galleryCacheKey,
    loading: false,
    items: getCachedNasaGallery(galleryCacheKey) ?? [],
    failedUrls: {},
  });

  // Reset to Overview cleanly when switching to a different planet.
  useEffect(() => {
    setTab('overview');
  }, [body.id]);

  // Fetch up to 3 curated NASA photos when Gallery tab is opened.
  useEffect(() => {
    if (tab !== 'gallery') return;
    const hit = getCachedNasaGallery(galleryCacheKey);
    if (hit !== undefined) {
      setGalleryState({ key: galleryCacheKey, loading: false, items: hit, failedUrls: {} });
      return;
    }

    let cancelled = false;
    setGalleryState({ key: galleryCacheKey, loading: true, items: [], failedUrls: {} });

    fetchNasaGallery(
      { cacheKey: `planet:${body.id}`, kind: 'planet', id: body.id, name: body.name },
      3
    ).then((items) => {
      if (cancelled) return;
      setGalleryState({ key: galleryCacheKey, loading: false, items, failedUrls: {} });
    });

    return () => {
      cancelled = true;
    };
  }, [tab, body.id, body.name, galleryCacheKey]);

  const moons = MAJOR_MOONS.filter((m) => m.parentId === body.id);
  const missions = SPACECRAFT_LIST.filter((c) => c.associatedBodies.includes(body.id));
  const nearbyPlanetNeos = planetaryAsteroids.filter((p) => p.planet_id === body.id);
  const asteroidCount = body.isEarth ? earthAsteroids.length : nearbyPlanetNeos.length;

  const tabs: { id: DossierTab; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'gallery', label: 'Gallery' },
    { id: 'moons', label: 'Moons', count: moons.length },
    { id: 'missions', label: 'Missions', count: missions.length },
    { id: 'asteroids', label: 'Asteroids', count: body.isSun ? undefined : asteroidCount },
  ];

  const validGalleryItems = galleryState.items.filter((it) => !galleryState.failedUrls[it.url]);

  return (
    <div className="glass-panel dossier-panel hud-interactive">
      <div className="card-header" style={{ marginBottom: 6 }}>
        <span className="eyebrow">{body.category}</span>
        <button className="icon-btn" aria-label="Close planet dossier" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <h2 className="asteroid-name" style={{ fontSize: '1.2rem', marginBottom: 10 }}>
        {body.name}
      </h2>

      {/* Tab bar */}
      <div className="dossier-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`dossier-tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.count !== undefined && t.count > 0 && (
              <span className="dossier-tab-count">{t.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab body */}
      <div className="dossier-body">
        {tab === 'overview' && (
          <>
            <p className="dossier-lead">{body.highlight}</p>

            <div
              className={`mag-summary ${body.hasMagnetosphere ? 'has-field' : 'no-field'}`}
              style={{
                marginTop: 8,
                marginBottom: 12,
                borderWidth: showMagneticHighlight ? 1.5 : 1,
              }}
            >
              <div className="mag-title">
                {body.hasMagnetosphere
                  ? 'Global Dipole Magnetosphere'
                  : body.isSun
                  ? 'Solar Heliosphere Dynamo'
                  : 'No Global Magnetic Field'}
              </div>
              <div className="mag-strength">{body.magneticFieldStrength}</div>
              <div className="mag-note">{body.magnetosphereNote}</div>
            </div>

            <div className="telemetry-grid" style={{ marginTop: 0, paddingTop: 10 }}>
              <div>
                <div className="metric-label">Mass</div>
                <div className="metric-value">{body.mass}</div>
              </div>
              <div>
                <div className="metric-label">Diameter</div>
                <div className="metric-value">{body.diameterKm}</div>
              </div>
              <div>
                <div className="metric-label">Distance (Sun)</div>
                <div className="metric-value">{body.distanceAU}</div>
              </div>
              <div>
                <div className="metric-label">Orbital Period</div>
                <div className="metric-value">{body.orbitalPeriod}</div>
              </div>
              <div>
                <div className="metric-label">Day / Rotation</div>
                <div className="metric-value">{body.dayLength}</div>
              </div>
              <div>
                <div className="metric-label">Gravity</div>
                <div className="metric-value">{body.gravityMs2}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div className="metric-label">Temperature Range</div>
                <div className="metric-value">{body.surfaceTemp}</div>
              </div>
            </div>

            <div className="dossier-section">
              <div className="dossier-subheading">Composition</div>
              <div className="dossier-text">{body.composition}</div>
            </div>

            <div className="dossier-section">
              <div className="dossier-subheading">Atmosphere</div>
              <div className="dossier-text">{body.atmosphere}</div>
            </div>

            <div className="dossier-section">
              <div className="dossier-subheading">Notable Features</div>
              <ul className="dossier-list">
                {body.notableFeatures.map((feat) => (
                  <li key={feat}>{feat}</li>
                ))}
              </ul>
            </div>
          </>
        )}

        {tab === 'gallery' && (
          <div className="dossier-gallery">
            {galleryState.loading || galleryState.key !== galleryCacheKey ? (
              <>
                <div className="photo-skeleton" />
                <div className="photo-skeleton" style={{ marginTop: 10 }} />
              </>
            ) : validGalleryItems.length === 0 ? (
              <div className="photo-fallback">
                <Radar size={20} color="#7d90ad" />
                <div className="photo-fallback-text">
                  No archived NASA images available for {body.name} right now.
                </div>
              </div>
            ) : (
              validGalleryItems.map((img) => (
                <div key={img.url} className="gallery-item">
                  <div className="photo-frame">
                    <img
                      src={img.url}
                      alt={img.title}
                      loading="lazy"
                      onError={() =>
                        setGalleryState((prev) => ({
                          ...prev,
                          failedUrls: { ...prev.failedUrls, [img.url]: true },
                        }))
                      }
                    />
                  </div>
                  <div className="photo-caption">{img.caption}</div>
                  <div className="photo-credit">Credit: {img.credit}</div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'moons' && (
          <div>
            {moons.length === 0 ? (
              <div className="dossier-empty">
                {body.isSun
                  ? 'The Sun hosts 8 major planets rather than moons.'
                  : `${body.name} has no known natural satellites.`}
              </div>
            ) : (
              <div className="dossier-card-list">
                {moons.map((m) => (
                  <button
                    key={m.id}
                    className="dossier-row-btn"
                    onClick={() => onSelectMoon(m.id)}
                  >
                    <div className="dossier-row-head">
                      <span className="dossier-row-title">{m.name}</span>
                      <span className="dossier-row-stat">{m.diameterKm}</span>
                    </div>
                    <div className="dossier-row-sub">
                      {m.distanceFromParent} &middot; {m.orbitalPeriod}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'missions' && (
          <div>
            {missions.length === 0 ? (
              <div className="dossier-empty">
                No modeled spacecraft currently assigned to {body.name}.
              </div>
            ) : (
              <div className="dossier-card-list">
                {missions.map((c) => (
                  <button
                    key={c.id}
                    className="dossier-row-btn"
                    onClick={() => onSelectCraft(c.id)}
                  >
                    <div className="dossier-row-head">
                      <span className="dossier-row-title">{c.name}</span>
                      <span
                        className={`mission-status status-${c.status
                          .toLowerCase()
                          .replace(/\s+/g, '-')}`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="dossier-row-sub">
                      {c.agency} &middot; Launched {c.launchYear}
                    </div>
                    <div className="dossier-row-desc">{c.purpose}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'asteroids' && (
          <div>
            {body.isSun ? (
              <div className="dossier-empty">
                Select a planet to inspect nearby NASA close-approach asteroids.
              </div>
            ) : body.isEarth ? (
              <>
                <button
                  className="focus-btn"
                  style={{ marginTop: 0, marginBottom: 10 }}
                  onClick={onOpenEarthDefense}
                >
                  <Crosshair size={13} />
                  Open Threat Sandbox ({earthAsteroids.length} NEOs)
                </button>
                <div className="dossier-card-list">
                  {earthAsteroids
                    .slice()
                    .sort((a, b) => a.miss_distance_km - b.miss_distance_km)
                    .slice(0, 18)
                    .map((neo) => (
                      <button
                        key={`${neo.id}-${neo.close_approach_date}`}
                        className="dossier-row-btn"
                        onClick={() => onSelectAsteroid(neo)}
                      >
                        <div className="dossier-row-head">
                          <span className="dossier-row-title">{neo.name}</span>
                          <span
                            className={`search-badge ${
                              neo.is_potentially_hazardous_asteroid ? 'hazard' : ''
                            }`}
                          >
                            {neo.is_potentially_hazardous_asteroid ? 'PHA' : 'NEO'}
                          </span>
                        </div>
                        <div className="dossier-row-sub">
                          {(neo.miss_distance_km / 1_000_000).toFixed(2)}M km &middot;{' '}
                          {neo.estimated_diameter_avg_m.toFixed(0)} m &middot;{' '}
                          {neo.close_approach_date}
                        </div>
                      </button>
                    ))}
                </div>
              </>
            ) : nearbyPlanetNeos.length === 0 ? (
              <div className="dossier-empty">
                No NEO close approaches within NASA JPL&apos;s catalog window for {body.name}.
              </div>
            ) : (
              <div className="dossier-card-list">
                {nearbyPlanetNeos.map((neo) => (
                  <button
                    key={neo.id}
                    className="dossier-row-btn"
                    onClick={() => onSelectPlanetaryAsteroid(neo)}
                  >
                    <div className="dossier-row-head">
                      <span className="dossier-row-title">{neo.designation}</span>
                      <span className="dossier-row-stat">{neo.dist_au.toFixed(3)} AU</span>
                    </div>
                    <div className="dossier-row-sub">
                      {neo.v_rel_kms.toFixed(1)} km/s &middot; {neo.approach_date}
                      {neo.h_mag !== null ? ` · H=${neo.h_mag.toFixed(1)}` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
