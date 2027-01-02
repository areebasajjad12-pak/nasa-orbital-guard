import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  ChevronDown,
  Compass,
  Globe,
  Home,
  Magnet,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { InspectorCard, type InspectorData } from './components/InspectorCard';
import { SpaceScene } from './components/SpaceScene';
import type { UserPlotPoint } from './components/UserDataCloud';
import { NAV_SECTIONS, type NavSectionId } from './data/navSections';

const MLAgentLab = lazy(() => import('./components/MLAgentLab'));
import { MAJOR_MOONS, MOON_BY_ID, SPACECRAFT_BY_ID, SPACECRAFT_LIST } from './data/catalog';
import { EXOPLANET_BY_ID, EXOPLANET_SYSTEMS } from './data/exoplanets';
import { BODY_ORIGIN, MOON_ORIGIN, extractAsteroidDiscovery } from './data/origins';
import { BODY_BY_ID, CELESTIAL_BODIES } from './data/solarSystem';
import { predictHazardProbability } from './lib/ml';
import type {
  Asteroid,
  CameraTargetMode,
  LayerVisibility,
  ModelPayload,
  PlanetaryAsteroid,
  SandboxParams,
  ViewReferenceMode,
} from './types';

type SearchEntry =
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'planet'; id: string }
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'moon'; id: string }
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'spacecraft'; id: string }
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'asteroid'; asteroid: Asteroid }
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'planetary-asteroid'; asteroid: PlanetaryAsteroid }
  | { key: string; title: string; meta: string; badge: string; isHazard?: boolean; kind: 'exoplanet'; id: string };

function formatLaunchTelemetry(u: number): {
  altitude: string;
  velocity: string;
  stage: string;
} {
  if (u < 0.34) {
    const t = u / 0.34;
    const alt = Math.round(t * 400);
    const vel = (t * 7.66).toFixed(2);
    return { altitude: `${alt.toLocaleString()} km`, velocity: `${vel} km/s`, stage: 'Launch' };
  }
  if (u < 0.72) {
    const t = (u - 0.34) / 0.38;
    const alt = Math.round(400 + Math.pow(t, 2.1) * 384000);
    const vel = (7.66 + t * 3.14).toFixed(2);
    return {
      altitude: alt >= 1000 ? `${alt.toLocaleString()} km` : `${alt} km`,
      velocity: `${vel} km/s`,
      stage: 'Low Earth Orbit',
    };
  }
  const t = (u - 0.72) / 0.28;
  const altM = (0.384 + t * 1.116).toFixed(2);
  const vel = (10.8 + t * 19.0).toFixed(1);
  return {
    altitude: `${altM}M km`,
    velocity: `${vel} km/s`,
    stage: 'Interplanetary Space',
  };
}

export default function App() {
  const [asteroids, setAsteroids] = useState<Asteroid[]>([]);
  const [planetaryAsteroids, setPlanetaryAsteroids] = useState<PlanetaryAsteroid[]>([]);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Clean zero-clutter live space state
  const [viewMode, setViewMode] = useState<ViewReferenceMode>('ecliptic');
  const [showMagnetic, setShowMagnetic] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);

  const [selectedAsteroid, setSelectedAsteroid] = useState<Asteroid | null>(null);
  const [selectedPlanetaryAsteroid, setSelectedPlanetaryAsteroid] =
    useState<PlanetaryAsteroid | null>(null);
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [selectedMoonId, setSelectedMoonId] = useState<string | null>(null);
  const [selectedCraftId, setSelectedCraftId] = useState<string | null>(null);
  const [selectedExoId, setSelectedExoId] = useState<string | null>(null);
  const [galaxyViewActive, setGalaxyViewActive] = useState(false);

  const [cameraMode, setCameraMode] = useState<CameraTargetMode>('solar');
  const [cameraTrigger, setCameraTrigger] = useState(0);

  const [launchTrigger, setLaunchTrigger] = useState(0);
  const [skipIntroTrigger, setSkipIntroTrigger] = useState(0);
  const [launchState, setLaunchState] = useState<{ progress: number; active: boolean }>({
    progress: 0,
    active: true,
  });

  const [exploreOpen, setExploreOpen] = useState(false);
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [mlLabOpen, setMlLabOpen] = useState(false);
  const [dataSourceMode, setDataSourceMode] = useState<'nasa' | 'user'>('nasa');
  const [userPlotPoints, setUserPlotPoints] = useState<UserPlotPoint[]>([]);
  const [selectedUserPointIdx, setSelectedUserPointIdx] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLDivElement>(null);

  const sandbox: SandboxParams = useMemo(
    () => ({ diameterM: 280, velocityKmh: 62000, missDistanceKm: 18000000 }),
    []
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/asteroids.json').then((res) => {
        if (!res.ok) throw new Error(`asteroids.json HTTP ${res.status}`);
        return res.json() as Promise<Asteroid[]>;
      }),
      fetch('/model.json').then((res) => {
        if (!res.ok) throw new Error(`model.json HTTP ${res.status}`);
        return res.json() as Promise<ModelPayload>;
      }),
      fetch('/planetary_asteroids.json')
        .then((res) => (res.ok ? (res.json() as Promise<PlanetaryAsteroid[]>) : []))
        .catch(() => [] as PlanetaryAsteroid[]),
    ])
      .then(([neoData, modelData, planetNeoData]) => {
        if (!active) return;
        setAsteroids(neoData);
        setModel(modelData);
        setPlanetaryAsteroids(planetNeoData);
      })
      .catch((err: Error) => {
        if (!active) return;
        setLoadError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const sandboxHazardProb = useMemo(
    () =>
      predictHazardProbability(
        model,
        sandbox.diameterM,
        sandbox.velocityKmh,
        sandbox.missDistanceKm
      ),
    [model, sandbox]
  );

  // All living objects visible in serene space without floating dashboard clutter.
  const layers: LayerVisibility = useMemo(
    () => ({
      belts: viewMode === 'ecliptic',
      moons: true,
      satellites: true,
      labels: true,
    }),
    [viewMode]
  );

  const timeScale = isPlaying ? (viewMode === 'helix' ? 3.8 : 1.0) : 0;

  const clearSelection = useCallback(() => {
    setSelectedAsteroid(null);
    setSelectedPlanetaryAsteroid(null);
    setSelectedBodyId(null);
    setSelectedMoonId(null);
    setSelectedCraftId(null);
    setSelectedExoId(null);
  }, []);

  const handleReturnToSolar = () => {
    clearSelection();
    setGalaxyViewActive(false);
    setCameraMode('solar');
    setCameraTrigger((prev) => prev + 1);
  };

  const handleOpenGalaxy = () => {
    clearSelection();
    setExploreOpen(false);
    setGalaxyViewActive(true);
    setCameraMode('galaxy');
    setCameraTrigger((prev) => prev + 1);
  };

  const handleSelectExo = (exoId: string) => {
    clearSelection();
    setGalaxyViewActive(true);
    setSelectedExoId(exoId);
    setCameraMode('exoplanet');
    setCameraTrigger((prev) => prev + 1);
  };

  const handleLaunchTelemetry = useCallback((progress: number, active: boolean) => {
    setLaunchState({ progress, active });
  }, []);

  const handleSelectNavSection = (id: NavSectionId) => {
    setNavMenuOpen(false);
    setExploreOpen(false);
    if (id === 'home') {
      setMlLabOpen(false);
      setGalaxyViewActive(false);
      handleReplayLaunch();
    } else if (id === 'solar') {
      setMlLabOpen(false);
      if (launchState.active) handleSkipIntro();
      handleReturnToSolar();
    } else if (id === 'galaxy') {
      setMlLabOpen(false);
      if (launchState.active) handleSkipIntro();
      handleOpenGalaxy();
    } else if (id === 'ml-lab') {
      if (launchState.active) handleSkipIntro();
      clearSelection();
      setGalaxyViewActive(false);
      setCameraMode('solar');
      setCameraTrigger((prev) => prev + 1);
      setMlLabOpen(true);
    }
  };

  const activeNavSection: NavSectionId = mlLabOpen
    ? 'ml-lab'
    : galaxyViewActive
    ? 'galaxy'
    : launchState.active
    ? 'home'
    : 'solar';

  useEffect(() => {
    if (!navMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setNavMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [navMenuOpen]);

  const handleReplayLaunch = () => {
    clearSelection();
    setExploreOpen(false);
    setLaunchTrigger((prev) => prev + 1);
  };

  const handleSkipIntro = () => {
    setLaunchState({ progress: 1, active: false });
    setSkipIntroTrigger((prev) => prev + 1);
  };

  const handleSelectAsteroid = (neo: Asteroid | null) => {
    clearSelection();
    setSelectedAsteroid(neo);
    if (neo) {
      setCameraMode('asteroid');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectPlanetaryAsteroid = (neo: PlanetaryAsteroid | null) => {
    clearSelection();
    setSelectedPlanetaryAsteroid(neo);
    if (neo) {
      setCameraMode('planetary-asteroid');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectBody = (bodyId: string | null) => {
    clearSelection();
    setSelectedBodyId(bodyId);
    if (bodyId) {
      setCameraMode('planet');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectMoon = (moonId: string | null) => {
    clearSelection();
    setSelectedMoonId(moonId);
    if (moonId) {
      setCameraMode('moon');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectCraft = (craftId: string | null) => {
    clearSelection();
    setSelectedCraftId(craftId);
    if (craftId) {
      setCameraMode('spacecraft');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  // Global keyboard shortcuts: Ctrl+K (Explore), Space (Play/Pause), Esc (Close), R (Replay)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (mlLabOpen) setMlLabOpen(false);
        setExploreOpen((prev) => !prev);
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') {
        if (navMenuOpen) setNavMenuOpen(false);
        else if (mlLabOpen) setMlLabOpen(false);
        else if (exploreOpen) setExploreOpen(false);
        else clearSelection();
        return;
      }
      if (isInput || mlLabOpen) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key.toLowerCase() === 'r') {
        clearSelection();
        setCameraMode('solar');
        setCameraTrigger((prev) => prev + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exploreOpen, mlLabOpen, navMenuOpen, clearSelection]);

  useEffect(() => {
    if (exploreOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    } else {
      setSearchQuery('');
    }
  }, [exploreOpen]);

  const searchCatalog = useMemo<SearchEntry[]>(() => {
    const list: SearchEntry[] = [];
    for (const body of CELESTIAL_BODIES) {
      list.push({
        key: `planet:${body.id}`,
        title: body.name,
        meta: `${body.category} · ${body.distanceAU}`,
        badge: body.isSun ? 'STAR' : 'PLANET',
        kind: 'planet',
        id: body.id,
      });
    }
    for (const exo of EXOPLANET_SYSTEMS) {
      list.push({
        key: `exo:${exo.id}`,
        title: exo.name,
        meta: `${exo.distanceLy} · ${exo.statusLabel}`,
        badge: 'EXO',
        kind: 'exoplanet',
        id: exo.id,
      });
    }
    for (const moon of MAJOR_MOONS) {
      list.push({
        key: `moon:${moon.id}`,
        title: moon.name,
        meta: `Orbits ${BODY_BY_ID[moon.parentId]?.name ?? moon.parentId} · ${moon.diameterKm}`,
        badge: 'MOON',
        kind: 'moon',
        id: moon.id,
      });
    }
    for (const craft of SPACECRAFT_LIST) {
      list.push({
        key: `craft:${craft.id}`,
        title: craft.name,
        meta: `${craft.status} · ${craft.location}`,
        badge: 'CRAFT',
        kind: 'spacecraft',
        id: craft.id,
      });
    }
    for (const neo of asteroids) {
      list.push({
        key: `neo:${neo.id}:${neo.close_approach_date}`,
        title: neo.name,
        meta: `Earth NEO · ${(neo.miss_distance_km / 1_000_000).toFixed(2)}M km`,
        badge: neo.is_potentially_hazardous_asteroid ? 'PHA' : 'NEO',
        isHazard: neo.is_potentially_hazardous_asteroid,
        kind: 'asteroid',
        asteroid: neo,
      });
    }
    for (const pneo of planetaryAsteroids) {
      list.push({
        key: `pneo:${pneo.id}`,
        title: pneo.designation,
        meta: `${pneo.planet_name} · ${pneo.dist_au.toFixed(3)} AU`,
        badge: pneo.planet_name.slice(0, 4).toUpperCase(),
        kind: 'planetary-asteroid',
        asteroid: pneo,
      });
    }
    return list;
  }, [asteroids, planetaryAsteroids]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchCatalog.slice(0, 20);
    return searchCatalog
      .filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.meta.toLowerCase().includes(q) ||
          e.badge.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [searchCatalog, searchQuery]);

  useEffect(() => {
    setActiveIdx(0);
  }, [searchQuery, exploreOpen]);

  const commitEntry = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    setExploreOpen(false);
    if (entry.kind === 'planet') handleSelectBody(entry.id);
    else if (entry.kind === 'moon') handleSelectMoon(entry.id);
    else if (entry.kind === 'spacecraft') handleSelectCraft(entry.id);
    else if (entry.kind === 'asteroid') handleSelectAsteroid(entry.asteroid);
    else if (entry.kind === 'exoplanet') handleSelectExo(entry.id);
    else handleSelectPlanetaryAsteroid(entry.asteroid);
  };

  // Build the unified 4-section InspectorCard payload for ANY clicked object.
  const inspectorData: InspectorData | null = useMemo(() => {
    if (selectedExoId) {
      const exo = EXOPLANET_BY_ID[selectedExoId];
      if (!exo) return null;
      return {
        category: `NASA Exoplanet Archive · ${exo.hostStar}`,
        title: exo.name,
        badge: { label: exo.statusLabel, tone: exo.statusTone },
        whatIsIt: exo.whatIsIt,
        whenLabel: 'When was it discovered?',
        whenDiscovered: exo.discovery,
        doingNow: exo.doingNow,
        photoRequest: {
          cacheKey: `exoplanet:${exo.id}`,
          kind: 'exoplanet',
          id: exo.id,
          name: exo.name,
        },
      };
    }
    if (selectedBodyId) {
      const b = BODY_BY_ID[selectedBodyId];
      if (!b) return null;
      return {
        category: b.category,
        title: b.name,
        badge: b.hasMagnetosphere
          ? { label: 'Magnetosphere', tone: 'safe' }
          : b.isSun
          ? { label: 'Star', tone: 'amber' }
          : { label: 'No Global Field', tone: 'neutral' },
        whatIsIt: `${b.highlight} ${b.composition}`,
        whenDiscovered: BODY_ORIGIN[b.id] ?? 'Formed ~4.5 billion years ago.',
        doingNow: `Orbiting ${b.isSun ? 'the Milky Way center' : `the Sun at ${b.distanceAU}`} · Speed: ${b.orbitalVelocity} · Temp: ${b.surfaceTemp}`,
        photoRequest: { cacheKey: `planet:${b.id}`, kind: 'planet', id: b.id, name: b.name },
      };
    }
    if (selectedMoonId) {
      const m = MOON_BY_ID[selectedMoonId];
      if (!m) return null;
      const parent = BODY_BY_ID[m.parentId]?.name ?? m.parentId;
      return {
        category: `Natural Satellite · ${parent}`,
        title: m.name,
        whatIsIt: m.highlight,
        whenDiscovered: MOON_ORIGIN[m.id] ?? `Orbits ${parent}.`,
        doingNow: `Orbiting ${parent} at ${m.distanceFromParent} · Period: ${m.orbitalPeriod} · Surface: ${m.surfaceTemp}`,
        photoRequest: { cacheKey: `moon:${m.id}`, kind: 'moon', id: m.id, name: m.name },
      };
    }
    if (selectedCraftId) {
      const c = SPACECRAFT_BY_ID[selectedCraftId];
      if (!c) return null;
      return {
        category: `Spacecraft · ${c.agency}`,
        title: c.name,
        badge: {
          label: c.status,
          tone: c.status === 'Active' ? 'safe' : c.status === 'En Route' ? 'amber' : 'neutral',
        },
        whatIsIt: `${c.purpose}. ${c.highlight}`,
        whenDiscovered: `Launched in ${c.launchYear} by ${c.agency}.`,
        doingNow: `${c.status} · Location: ${c.location} (${c.altitudeOrDist})`,
        photoRequest: { cacheKey: `spacecraft:${c.id}`, kind: 'spacecraft', id: c.id, name: c.name },
      };
    }
    if (selectedAsteroid) {
      const a = selectedAsteroid;
      return {
        category: `Earth NEO · ID ${a.id}`,
        title: a.name,
        badge: a.is_potentially_hazardous_asteroid
          ? { label: 'Hazardous', tone: 'hazard' }
          : { label: 'Safe', tone: 'safe' },
        whatIsIt: `A rocky Near-Earth Object averaging ${a.estimated_diameter_avg_m.toFixed(1)} m wide (${a.estimated_diameter_min_m.toFixed(0)}–${a.estimated_diameter_max_m.toFixed(0)} m). PHA-label score: ${(a.hazard_probability * 100).toFixed(1)}%.`,
        whenDiscovered: extractAsteroidDiscovery(a.name, `NASA NeoWs ID ${a.id}`),
        doingNow: `Closest pass: ${a.close_approach_date} · Miss distance: ${(a.miss_distance_km / 1_000_000).toFixed(2)}M km · Speed: ${Math.round(a.relative_velocity_kmh).toLocaleString()} km/h`,
        photoRequest: { cacheKey: `asteroid:${a.id}`, kind: 'asteroid', id: a.id, name: a.name },
      };
    }
    if (selectedPlanetaryAsteroid) {
      const p = selectedPlanetaryAsteroid;
      return {
        category: `JPL Close Approach · ${p.planet_name}`,
        title: p.designation,
        badge: { label: p.planet_name, tone: 'amber' },
        whatIsIt: `A small Solar System body passing near ${p.planet_name}${p.h_mag !== null ? ` with absolute magnitude H = ${p.h_mag.toFixed(2)}` : ''}.`,
        whenDiscovered: extractAsteroidDiscovery(p.designation, `NASA JPL SBDB`),
        doingNow: `Approach: ${p.approach_date} · Dist: ${p.dist_au.toFixed(4)} AU (${(p.dist_km / 1_000_000).toFixed(2)}M km) · Speed: ${p.v_rel_kms.toFixed(2)} km/s`,
        photoRequest: {
          cacheKey: `pneo:${p.id}`,
          kind: 'planetary-asteroid',
          id: p.id,
          name: p.designation,
        },
      };
    }
    return null;
  }, [
    selectedExoId,
    selectedBodyId,
    selectedMoonId,
    selectedCraftId,
    selectedAsteroid,
    selectedPlanetaryAsteroid,
  ]);

  const telemetry = formatLaunchTelemetry(launchState.progress);

  if (loadError) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#02040a',
          color: '#e6ecf5',
          fontFamily: 'var(--mono)',
          padding: 24,
        }}
      >
        <div>DATA LOAD ERROR: {loadError}</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="scene-layer">
        <SpaceScene
          asteroids={asteroids}
          planetaryAsteroids={planetaryAsteroids}
          neoFilter="all"
          layers={layers}
          viewMode={viewMode}
          showAsteroids={true}
          showMagnetic={showMagnetic}
          timeScale={timeScale}
          selectedAsteroid={selectedAsteroid}
          onSelectAsteroid={handleSelectAsteroid}
          selectedPlanetaryAsteroid={selectedPlanetaryAsteroid}
          onSelectPlanetaryAsteroid={handleSelectPlanetaryAsteroid}
          selectedBodyId={selectedBodyId}
          onSelectBody={handleSelectBody}
          selectedMoonId={selectedMoonId}
          onSelectMoon={handleSelectMoon}
          selectedCraftId={selectedCraftId}
          onSelectCraft={handleSelectCraft}
          selectedExoId={selectedExoId}
          onSelectExo={handleSelectExo}
          onClearSelection={clearSelection}
          galaxyForced={galaxyViewActive}
          dataSourceMode={dataSourceMode}
          userPlotPoints={userPlotPoints}
          selectedUserPointIdx={selectedUserPointIdx}
          onSelectUserPoint={(idx) => {
            setSelectedUserPointIdx(idx);
            if (idx !== null) clearSelection();
          }}
          showSandbox={false}
          sandbox={sandbox}
          sandboxHazardProb={sandboxHazardProb}
          deflected={false}
          impactTrigger={0}
          onImpactPhaseChange={() => {}}
          cameraMode={cameraMode}
          cameraTrigger={cameraTrigger}
          launchTrigger={launchTrigger}
          skipIntroTrigger={skipIntroTrigger}
          onLaunchTelemetry={handleLaunchTelemetry}
        />
      </div>

      {/* Zero-clutter cockpit overlay */}
      <div className="hud-layer">
        {/* Top bar: clickable ORBITALGUARD nav dropdown + minimal Galaxy View & Explore triggers */}
        <div className="top-bar">
          <div className="nav-brand-wrap hud-interactive" ref={navRef}>
            <button
              className={`cockpit-brand nav-brand-btn ${navMenuOpen ? 'open' : ''}`}
              onClick={() => setNavMenuOpen((p) => !p)}
              aria-expanded={navMenuOpen}
              aria-haspopup="menu"
            >
              <span className="brand-dot" />
              <span>ORBITALGUARD</span>
              <ChevronDown
                size={13}
                className={`nav-chevron ${navMenuOpen ? 'open' : ''}`}
              />
            </button>

            {navMenuOpen && (
              <div className="glass-panel nav-dropdown" role="menu">
                {NAV_SECTIONS.map((sec) => {
                  const isActive = activeNavSection === sec.id;
                  const Icon =
                    sec.id === 'home'
                      ? Home
                      : sec.id === 'solar'
                      ? Orbit
                      : sec.id === 'galaxy'
                      ? Globe
                      : Brain;
                  return (
                    <button
                      key={sec.id}
                      role="menuitem"
                      className={`nav-item ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectNavSection(sec.id)}
                    >
                      <Icon size={14} className="nav-item-icon" />
                      <div className="nav-item-text">
                        <span className="nav-item-label">{sec.label}</span>
                        <span className="nav-item-sub">{sec.subtitle}</span>
                      </div>
                      {isActive && <span className="nav-active-dot" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!launchState.active && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                className={`glass-panel explore-trigger hud-interactive ${
                  galaxyViewActive ? 'galaxy-active' : ''
                }`}
                onClick={galaxyViewActive ? handleReturnToSolar : handleOpenGalaxy}
              >
                <Globe size={13} />
                <span>{galaxyViewActive ? 'Solar System' : 'Galaxy View'}</span>
              </button>
              <button
                className="glass-panel explore-trigger hud-interactive"
                onClick={() => setExploreOpen(true)}
              >
                <Search size={13} />
                <span>Explore</span>
                <kbd className="search-kbd">Ctrl K</kbd>
              </button>
            </div>
          )}
        </div>

        {/* Middle row: ONE sleek 4-section InspectorCard on the left when anything is clicked */}
        <div className="middle-row">
          <div>
            {inspectorData && !launchState.active && !mlLabOpen && (
              <InspectorCard data={inspectorData} onClose={clearSelection} />
            )}
          </div>
          <div />
        </div>

        {/* Bottom bar: Launch Telemetry + Skip Intro during ascent, OR subtle Replay Launch afterward */}
        <div className="bottom-bar">
          {launchState.active ? (
            <>
              <div className="glass-panel launch-telemetry">
                <div className="launch-stat">
                  <span className="launch-label">ALTITUDE</span>
                  <span className="launch-val">{telemetry.altitude}</span>
                </div>
                <span className="launch-sep" />
                <div className="launch-stat">
                  <span className="launch-label">VELOCITY</span>
                  <span className="launch-val">{telemetry.velocity}</span>
                </div>
                <span className="launch-sep" />
                <div className="launch-stat">
                  <span className="launch-label">STAGE</span>
                  <span className="launch-val launch-stage">{telemetry.stage}</span>
                </div>
              </div>

              <button
                className="glass-panel skip-intro-btn hud-interactive"
                onClick={handleSkipIntro}
              >
                Skip Intro
              </button>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  className="glass-panel replay-launch-btn hud-interactive"
                  onClick={handleReplayLaunch}
                >
                  <RotateCcw size={12} />
                  Replay Launch
                </button>
                {(galaxyViewActive || selectedExoId) && (
                  <button
                    className="glass-panel return-home-btn hud-interactive"
                    onClick={handleReturnToSolar}
                  >
                    <Orbit size={12} />
                    Return to Solar System
                  </button>
                )}
              </div>

              <div className="cockpit-hint">
                ZOOM PAST NEPTUNE FOR MILKY WAY &middot; CLICK ANY OBJECT
              </div>
            </>
          )}
        </div>
      </div>

      {/* Minimal Explore / Search Palette (Ctrl+K) */}
      {exploreOpen && (
        <div className="modal-backdrop search-backdrop" onClick={() => setExploreOpen(false)}>
          <div className="search-modal" onClick={(e) => e.stopPropagation()}>
            <div className="search-input-row">
              <Search size={15} color="#8a99b3" />
              <input
                ref={searchInputRef}
                className="search-input"
                type="text"
                placeholder="Jump to any planet, moon, spacecraft, or asteroid..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(filteredEntries.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    commitEntry(filteredEntries[activeIdx]);
                  }
                }}
              />
              <button
                className="icon-btn"
                aria-label="Close explore"
                onClick={() => setExploreOpen(false)}
              >
                <X size={14} />
              </button>
            </div>

            {/* Subtle inline scene toggles inside Explore menu so the canvas stays uncluttered */}
            <div className="explore-quick-row">
              <button
                className={`filter-btn ${showMagnetic ? 'active' : ''}`}
                onClick={() => setShowMagnetic((p) => !p)}
              >
                <Magnet size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Magnetic Fields
              </button>
              <button
                className={`filter-btn ${viewMode === 'helix' ? 'active' : ''}`}
                onClick={() => setViewMode((v) => (v === 'helix' ? 'ecliptic' : 'helix'))}
              >
                <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Galactic Helix
              </button>
              <button
                className="filter-btn"
                onClick={() => setIsPlaying((p) => !p)}
              >
                {isPlaying ? (
                  <Pause size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                ) : (
                  <Play size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                )}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                className={`filter-btn ${galaxyViewActive ? 'active' : ''}`}
                onClick={handleOpenGalaxy}
              >
                <Globe size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Galaxy View
              </button>
              <button
                className="filter-btn"
                onClick={() => {
                  setExploreOpen(false);
                  clearSelection();
                  setGalaxyViewActive(false);
                  setCameraMode('solar');
                  setCameraTrigger((t) => t + 1);
                }}
              >
                <Compass size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Solar Overview
              </button>
              <button
                className="filter-btn"
                onClick={() => {
                  setExploreOpen(false);
                  clearSelection();
                  setCameraMode('earth');
                  setCameraTrigger((t) => t + 1);
                }}
              >
                <Orbit size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Earth Orbit
              </button>
              <button
                className="filter-btn ml-lab-trigger"
                onClick={() => {
                  setExploreOpen(false);
                  setMlLabOpen(true);
                }}
              >
                <Brain size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                ML Agent Lab
              </button>
            </div>

            <div className="search-results">
              {filteredEntries.length === 0 ? (
                <div className="search-empty">No matching objects found.</div>
              ) : (
                filteredEntries.map((entry, idx) => (
                  <button
                    key={entry.key}
                    className={`search-item ${idx === activeIdx ? 'active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => commitEntry(entry)}
                  >
                    <div className="search-item-main">
                      <span className="search-item-title">{entry.title}</span>
                      <span className="search-item-meta">{entry.meta}</span>
                    </div>
                    <span className={`search-badge ${entry.isHazard ? 'hazard' : ''}`}>
                      {entry.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lazy-loaded split-side in-browser ML Agent Lab drawers */}
      {mlLabOpen && (
        <Suspense
          fallback={
            <div className="ml-loading-corner">
              <div className="glass-panel ml-loading-pill">Loading ML Agent Lab…</div>
            </div>
          }
        >
          <MLAgentLab
            dataSourceMode={dataSourceMode}
            onDataSourceModeChange={setDataSourceMode}
            onPlotPointsChange={setUserPlotPoints}
            selectedPointIdx={selectedUserPointIdx}
            onSelectPointIdx={setSelectedUserPointIdx}
            onClose={() => setMlLabOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
