import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  Compass,
  Crosshair,
  Flame,
  Globe,
  Magnet,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  Search,
  Shield,
  SkipForward,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { MAJOR_MOONS, MOON_BY_ID, SPACECRAFT_BY_ID, SPACECRAFT_LIST } from '../data/catalog';
import { BODY_BY_ID, CELESTIAL_BODIES } from '../data/solarSystem';
import { estimateImpact, formatMegatons, getEnergyComparison } from '../lib/ml';
import { NasaPhotoCard } from './NasaPhotoCard';
import { PlanetDossier } from './PlanetDossier';
import type { NasaPhotoRequest } from '../services/nasaImages';
import type {
  Asteroid,
  CameraTargetMode,
  DeflectionResult,
  FocusMode,
  ModelMetrics,
  NeoFilterMode,
  PlanetaryAsteroid,
  SandboxParams,
  ViewReferenceMode,
} from '../types';

export type SearchSelection =
  | { kind: 'planet'; id: string }
  | { kind: 'moon'; id: string }
  | { kind: 'spacecraft'; id: string }
  | { kind: 'asteroid'; asteroid: Asteroid }
  | { kind: 'planetary-asteroid'; asteroid: PlanetaryAsteroid };

interface SearchEntry {
  key: string;
  title: string;
  meta: string;
  badge: string;
  isHazard?: boolean;
  selection: SearchSelection;
}

interface HudOverlayProps {
  asteroids: Asteroid[];
  planetaryAsteroids: PlanetaryAsteroid[];
  totalAsteroids: number;
  hazardousCount: number;
  activeModes: FocusMode[];
  onToggleMode: (mode: FocusMode) => void;
  viewMode: ViewReferenceMode;
  onChangeViewMode: (mode: ViewReferenceMode) => void;
  onResetView: () => void;
  neoFilter: NeoFilterMode;
  onChangeNeoFilter: (filter: NeoFilterMode) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  simSpeed: 1 | 5 | 20;
  onChangeSimSpeed: (speed: 1 | 5 | 20) => void;
  onJump: (mode: CameraTargetMode) => void;
  onSearchSelect: (selection: SearchSelection) => void;
  selectedAsteroid: Asteroid | null;
  onSelectAsteroid: (asteroid: Asteroid | null) => void;
  onCloseAsteroid: () => void;
  selectedPlanetaryAsteroid: PlanetaryAsteroid | null;
  onSelectPlanetaryAsteroid: (asteroid: PlanetaryAsteroid | null) => void;
  onClosePlanetaryAsteroid: () => void;
  selectedBodyId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  onCloseBody: () => void;
  selectedMoonId: string | null;
  onSelectMoon: (moonId: string | null) => void;
  onCloseMoon: () => void;
  selectedCraftId: string | null;
  onSelectCraft: (craftId: string | null) => void;
  onCloseCraft: () => void;
  onLoadIntoSandbox: (asteroid: Asteroid) => void;
  showSandbox: boolean;
  canShowSandboxToggle: boolean;
  onToggleSandbox: () => void;
  sandbox: SandboxParams;
  onChangeSandbox: (next: SandboxParams) => void;
  sandboxHazardProb: number;
  impactPhase: 'idle' | 'approaching' | 'impacted';
  onSimulateImpact: () => void;
  onResetImpact: () => void;
  deflectionResult: DeflectionResult | null;
  onTestDeflection: () => void;
  tourActive: boolean;
  tourStepIndex: number;
  tourTotalSteps: number;
  tourTitle: string;
  tourCaption: string;
  onStartTour: () => void;
  onSkipTour: () => void;
  onStopTour: () => void;
  reportOpen: boolean;
  onToggleReport: (open: boolean) => void;
  showWelcome: boolean;
  onDismissWelcome: () => void;
  metrics: ModelMetrics | null;
}

const FOCUS_MODES: { id: FocusMode; label: string; icon: typeof Orbit }[] = [
  { id: 'asteroids', label: 'Asteroids', icon: Orbit },
  { id: 'satellites', label: 'Satellites', icon: Satellite },
  { id: 'magnetic', label: 'Magnetic Fields', icon: Magnet },
  { id: 'overview', label: 'Planet Overview', icon: Globe },
];

const SANDBOX_PRESETS: { label: string; params: SandboxParams }[] = [
  {
    label: 'Apophis Flyby',
    params: { diameterM: 370, velocityKmh: 30000, missDistanceKm: 500000 },
  },
  {
    label: 'Chelyabinsk-Class',
    params: { diameterM: 20, velocityKmh: 69000, missDistanceKm: 1000000 },
  },
  {
    label: 'City-Killer',
    params: { diameterM: 140, velocityKmh: 72000, missDistanceKm: 2500000 },
  },
  {
    label: 'Safe Pass',
    params: { diameterM: 35, velocityKmh: 28000, missDistanceKm: 52000000 },
  },
];

export function HudOverlay({
  asteroids,
  planetaryAsteroids,
  totalAsteroids,
  hazardousCount,
  activeModes,
  onToggleMode,
  viewMode,
  onChangeViewMode,
  onResetView,
  neoFilter,
  onChangeNeoFilter,
  isPlaying,
  onTogglePlay,
  simSpeed,
  onChangeSimSpeed,
  onJump,
  onSearchSelect,
  selectedAsteroid,
  onSelectAsteroid,
  onCloseAsteroid,
  selectedPlanetaryAsteroid,
  onSelectPlanetaryAsteroid,
  onClosePlanetaryAsteroid,
  selectedBodyId,
  onSelectBody,
  onCloseBody,
  selectedMoonId,
  onSelectMoon,
  onCloseMoon,
  selectedCraftId,
  onSelectCraft,
  onCloseCraft,
  onLoadIntoSandbox,
  showSandbox,
  canShowSandboxToggle,
  onToggleSandbox,
  sandbox,
  onChangeSandbox,
  sandboxHazardProb,
  impactPhase,
  onSimulateImpact,
  onResetImpact,
  deflectionResult,
  onTestDeflection,
  tourActive,
  tourStepIndex,
  tourTotalSteps,
  tourTitle,
  tourCaption,
  onStartTour,
  onSkipTour,
  onStopTour,
  reportOpen,
  onToggleReport,
  showWelcome,
  onDismissWelcome,
  metrics,
}: HudOverlayProps) {
  const isSandboxHazard = sandboxHazardProb >= 0.5;
  const impact = estimateImpact(sandbox.diameterM, sandbox.velocityKmh);
  const energyComparison = getEnergyComparison(impact.energyMegatons);
  const selectedBody = selectedBodyId ? BODY_BY_ID[selectedBodyId] : null;
  const selectedMoon = selectedMoonId ? MOON_BY_ID[selectedMoonId] : null;
  const selectedCraft = selectedCraftId ? SPACECRAFT_BY_ID[selectedCraftId] : null;
  const showMagneticInfo = activeModes.includes('magnetic');

  // Global search palette state (Ctrl+K / Cmd+K)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const searchCatalog = useMemo<SearchEntry[]>(() => {
    const entries: SearchEntry[] = [];
    for (const body of CELESTIAL_BODIES) {
      entries.push({
        key: `planet:${body.id}`,
        title: body.name,
        meta: `${body.category} · ${body.distanceAU}`,
        badge: body.isSun ? 'STAR' : 'PLANET',
        selection: { kind: 'planet', id: body.id },
      });
    }
    for (const moon of MAJOR_MOONS) {
      const parentName = BODY_BY_ID[moon.parentId]?.name ?? moon.parentId;
      entries.push({
        key: `moon:${moon.id}`,
        title: moon.name,
        meta: `Orbits ${parentName} · ${moon.diameterKm}`,
        badge: 'MOON',
        selection: { kind: 'moon', id: moon.id },
      });
    }
    for (const craft of SPACECRAFT_LIST) {
      entries.push({
        key: `craft:${craft.id}`,
        title: craft.name,
        meta: `${craft.location} · Launched ${craft.launchYear}`,
        badge: 'CRAFT',
        selection: { kind: 'spacecraft', id: craft.id },
      });
    }
    for (const neo of asteroids) {
      entries.push({
        key: `neo:${neo.id}:${neo.close_approach_date}`,
        title: neo.name,
        meta: `ID ${neo.id} · ${(neo.miss_distance_km / 1_000_000).toFixed(2)}M km · ${neo.estimated_diameter_avg_m.toFixed(0)} m`,
        badge: neo.is_potentially_hazardous_asteroid ? 'PHA' : 'NEO',
        isHazard: neo.is_potentially_hazardous_asteroid,
        selection: { kind: 'asteroid', asteroid: neo },
      });
    }
    for (const pneo of planetaryAsteroids) {
      entries.push({
        key: `pneo:${pneo.id}`,
        title: pneo.designation,
        meta: `${pneo.planet_name} · ${pneo.dist_au.toFixed(3)} AU · ${pneo.v_rel_kms.toFixed(1)} km/s`,
        badge: pneo.planet_name.slice(0, 4).toUpperCase(),
        selection: { kind: 'planetary-asteroid', asteroid: pneo },
      });
    }
    return entries;
  }, [asteroids, planetaryAsteroids]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchCatalog.slice(0, 18);
    return searchCatalog
      .filter(
        (entry) =>
          entry.title.toLowerCase().includes(q) ||
          entry.meta.toLowerCase().includes(q) ||
          entry.badge.toLowerCase().includes(q)
      )
      .slice(0, 24);
  }, [searchCatalog, searchQuery]);

  useEffect(() => {
    setActiveIdx(0);
  }, [searchQuery, searchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setSearchQuery('');
    }
  }, [searchOpen]);

  const commitSearchSelection = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    onSearchSelect(entry.selection);
    setSearchOpen(false);
  };

  // Linked data for the unified Planet Overview panel.
  const bodyMoons = selectedBody
    ? MAJOR_MOONS.filter((m) => m.parentId === selectedBody.id)
    : [];
  const bodyCrafts = selectedBody
    ? SPACECRAFT_LIST.filter((c) =>
        selectedBody.isEarth ? c.mode !== 'interstellar' : false
      )
    : [];
  // Separate photo preview card is used for moons, spacecraft, and asteroids;
  // planets show their multi-photo archive inside the unified tabbed PlanetDossier.
  const photoRequest: NasaPhotoRequest | null = selectedAsteroid
    ? {
        cacheKey: `asteroid:${selectedAsteroid.id}`,
        kind: 'asteroid',
        id: selectedAsteroid.id,
        name: selectedAsteroid.name,
      }
    : selectedPlanetaryAsteroid
    ? {
        cacheKey: `pneo:${selectedPlanetaryAsteroid.id}`,
        kind: 'planetary-asteroid',
        id: selectedPlanetaryAsteroid.id,
        name: selectedPlanetaryAsteroid.designation,
      }
    : selectedCraft
    ? {
        cacheKey: `spacecraft:${selectedCraft.id}`,
        kind: 'spacecraft',
        id: selectedCraft.id,
        name: selectedCraft.name,
      }
    : selectedMoon
    ? {
        cacheKey: `moon:${selectedMoon.id}`,
        kind: 'moon',
        id: selectedMoon.id,
        name: selectedMoon.name,
      }
    : null;

  return (
    <>
      <div className="hud-layer">
        {/* Top bar — calm & minimal */}
        <div className="top-bar">
          <div className="glass-panel brand-card hud-interactive">
            <div className="brand-mark" />
            <div>
              <div className="brand-title">OrbitalGuard</div>
              <div className="brand-sub">
                {activeModes.length === 0
                  ? 'SOLAR SYSTEM · SELECT A FOCUS MODE'
                  : activeModes.map((m) => m.toUpperCase()).join(' + ')}
              </div>
            </div>
          </div>

          <div className="top-controls">
            <button
              className="glass-panel search-trigger hud-interactive"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={13} />
              <span>Search...</span>
              <kbd className="search-kbd">Ctrl K</kbd>
            </button>

            <div className="glass-panel quick-jump hud-interactive">
              <button
                className={`jump-btn ${reportOpen ? 'active' : ''}`}
                onClick={() => onToggleReport(!reportOpen)}
              >
                <BarChart3 size={14} />
                Model Report Card
              </button>
              <button
                className={`jump-btn tour-start-btn ${tourActive ? 'active' : ''}`}
                onClick={() => (tourActive ? onStopTour() : onStartTour())}
              >
                <Compass size={14} />
                {tourActive ? 'Stop Tour' : 'Tour'}
              </button>
              <button
                className="jump-btn snapshot-btn"
                title="Download PNG snapshot"
                aria-label="Download PNG snapshot"
                onClick={() => {
                  const canvas = document.querySelector('canvas');
                  if (!canvas) return;
                  const link = document.createElement('a');
                  link.download = 'orbitalguard-snapshot.png';
                  link.href = canvas.toDataURL('image/png');
                  link.click();
                }}
              >
                <Camera size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Guided Tour Floating Banner */}
        {tourActive && (
          <div className="tour-banner-wrap">
            <div className="glass-panel tour-banner hud-interactive">
              <div className="tour-step-tag">
                {tourStepIndex + 1} / {tourTotalSteps}
              </div>
              <div className="tour-copy">
                <div className="tour-title">{tourTitle}</div>
                <div className="tour-caption">{tourCaption}</div>
              </div>
              <div className="tour-actions">
                <button className="filter-btn" onClick={onSkipTour}>
                  <SkipForward size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  Skip
                </button>
                <button className="filter-btn hazard-filter active" onClick={onStopTour}>
                  <Square size={10} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                  Stop
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Middle row */}
        <div className="middle-row">
          <div className="detail-photo-stack">
            {selectedAsteroid ? (
              <div className="glass-panel asteroid-card hud-interactive">
                <div className="card-header">
                  <span className="eyebrow">NASA NeoWs &middot; ID {selectedAsteroid.id}</span>
                  <button
                    className="icon-btn"
                    aria-label="Close asteroid card"
                    onClick={onCloseAsteroid}
                  >
                    <X size={14} />
                  </button>
                </div>

                <h2 className="asteroid-name">{selectedAsteroid.name}</h2>

                <span
                  className={`status-pill ${
                    selectedAsteroid.is_potentially_hazardous_asteroid ? 'hazard' : 'safe'
                  }`}
                >
                  <span className="dot" />
                  {selectedAsteroid.is_potentially_hazardous_asteroid
                    ? 'NASA Hazardous'
                    : 'NASA Safe'}
                </span>

                <div className="telemetry-grid">
                  <div>
                    <div className="metric-label">Avg Diameter</div>
                    <div className="metric-value">
                      {selectedAsteroid.estimated_diameter_avg_m.toFixed(1)} m
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Approach Date</div>
                    <div className="metric-value">{selectedAsteroid.close_approach_date}</div>
                  </div>
                  <div>
                    <div className="metric-label">Rel. Velocity</div>
                    <div className="metric-value">
                      {Math.round(selectedAsteroid.relative_velocity_kmh).toLocaleString()} km/h
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Miss Distance</div>
                    <div className="metric-value">
                      {(selectedAsteroid.miss_distance_km / 1_000_000).toFixed(2)}M km
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">ML Prediction</div>
                    <div
                      className="metric-value"
                      style={{
                        color:
                          selectedAsteroid.model_prediction === 1 ? '#ff9c92' : '#6ee0b8',
                      }}
                    >
                      {selectedAsteroid.model_prediction === 1 ? 'HAZARDOUS' : 'SAFE'}
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Hazard Prob.</div>
                    <div className="metric-value">
                      {(selectedAsteroid.hazard_probability * 100).toFixed(1)}%
                    </div>
                  </div>
                </div>

                <button
                  className="focus-btn"
                  onClick={() => onLoadIntoSandbox(selectedAsteroid)}
                >
                  <SlidersHorizontal size={13} />
                  Load into Threat Sandbox
                </button>
              </div>
            ) : selectedPlanetaryAsteroid ? (
              <div className="glass-panel asteroid-card hud-interactive">
                <div className="card-header">
                  <span className="eyebrow">
                    NASA JPL SBDB &middot; {selectedPlanetaryAsteroid.planet_name} Approach
                  </span>
                  <button
                    className="icon-btn"
                    aria-label="Close planetary asteroid card"
                    onClick={onClosePlanetaryAsteroid}
                  >
                    <X size={14} />
                  </button>
                </div>

                <h2 className="asteroid-name">{selectedPlanetaryAsteroid.designation}</h2>

                <span
                  className="status-pill safe"
                  style={{
                    color: '#f4d08c',
                    borderColor: 'rgba(243,179,80,0.4)',
                    background: 'rgba(243,179,80,0.12)',
                  }}
                >
                  <span className="dot" />
                  Target: {selectedPlanetaryAsteroid.planet_name}
                </span>

                <div className="telemetry-grid">
                  <div>
                    <div className="metric-label">Rel. Velocity</div>
                    <div className="metric-value">
                      {selectedPlanetaryAsteroid.v_rel_kms.toFixed(2)} km/s
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Abs. Magnitude (H)</div>
                    <div className="metric-value">
                      {selectedPlanetaryAsteroid.h_mag !== null
                        ? selectedPlanetaryAsteroid.h_mag.toFixed(2)
                        : 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Miss Dist. (AU)</div>
                    <div className="metric-value">
                      {selectedPlanetaryAsteroid.dist_au.toFixed(4)} AU
                    </div>
                  </div>
                  <div>
                    <div className="metric-label">Miss Dist. (km)</div>
                    <div className="metric-value">
                      {(selectedPlanetaryAsteroid.dist_km / 1_000_000).toFixed(2)}M km
                    </div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Close Approach Date</div>
                    <div className="metric-value">{selectedPlanetaryAsteroid.approach_date}</div>
                  </div>
                </div>
              </div>
            ) : selectedCraft ? (
              <div className="glass-panel asteroid-card hud-interactive">
                <div className="card-header">
                  <span className="eyebrow">Mission Telemetry &middot; {selectedCraft.status}</span>
                  <button
                    className="icon-btn"
                    aria-label="Close mission card"
                    onClick={onCloseCraft}
                  >
                    <X size={14} />
                  </button>
                </div>

                <h2 className="asteroid-name">{selectedCraft.name}</h2>

                <div className="body-highlight">{selectedCraft.highlight}</div>

                <div className="telemetry-grid">
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Purpose</div>
                    <div className="metric-value">{selectedCraft.purpose}</div>
                  </div>
                  <div>
                    <div className="metric-label">Orbit / Location</div>
                    <div className="metric-value">{selectedCraft.location}</div>
                  </div>
                  <div>
                    <div className="metric-label">Launched</div>
                    <div className="metric-value">{selectedCraft.launchYear}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Altitude / Distance</div>
                    <div className="metric-value">{selectedCraft.altitudeOrDist}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Agencies</div>
                    <div className="metric-value" style={{ fontSize: '0.72rem' }}>
                      {selectedCraft.agency}
                    </div>
                  </div>
                </div>
              </div>
            ) : selectedMoon ? (
              <div className="glass-panel asteroid-card hud-interactive">
                <div className="card-header">
                  <span className="eyebrow">
                    Natural Satellite &middot; Orbits{' '}
                    {BODY_BY_ID[selectedMoon.parentId]?.name ?? selectedMoon.parentId}
                  </span>
                  <button
                    className="icon-btn"
                    aria-label="Close moon card"
                    onClick={onCloseMoon}
                  >
                    <X size={14} />
                  </button>
                </div>

                <h2 className="asteroid-name">{selectedMoon.name}</h2>

                <div className="body-highlight">{selectedMoon.highlight}</div>

                <div className="telemetry-grid">
                  <div>
                    <div className="metric-label">Diameter</div>
                    <div className="metric-value">{selectedMoon.diameterKm}</div>
                  </div>
                  <div>
                    <div className="metric-label">Parent Dist.</div>
                    <div className="metric-value">{selectedMoon.distanceFromParent}</div>
                  </div>
                  <div>
                    <div className="metric-label">Gravity</div>
                    <div className="metric-value">{selectedMoon.gravityMs2}</div>
                  </div>
                  <div>
                    <div className="metric-label">Orbital Period</div>
                    <div className="metric-value">{selectedMoon.orbitalPeriod}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Surface Temp</div>
                    <div className="metric-value">{selectedMoon.surfaceTemp}</div>
                  </div>
                </div>

                <button
                  className="focus-btn"
                  onClick={() => onSelectBody(selectedMoon.parentId)}
                >
                  Back to {BODY_BY_ID[selectedMoon.parentId]?.name ?? 'Parent Planet'}
                </button>
              </div>
            ) : selectedBody ? (
              <PlanetDossier
                body={selectedBody}
                showMagneticHighlight={showMagneticInfo}
                earthAsteroids={asteroids}
                planetaryAsteroids={planetaryAsteroids}
                onClose={onCloseBody}
                onSelectMoon={onSelectMoon}
                onSelectCraft={onSelectCraft}
                onSelectAsteroid={onSelectAsteroid}
                onSelectPlanetaryAsteroid={onSelectPlanetaryAsteroid}
                onOpenEarthDefense={() => {
                  if (!activeModes.includes('asteroids')) onToggleMode('asteroids');
                }}
              />
            ) : null}

            {photoRequest && <NasaPhotoCard request={photoRequest} />}
          </div>

          {/* Right Threat Sandbox HUD — ONLY visible when Asteroids mode is active */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            {canShowSandboxToggle && (
              <button
                className="glass-panel toggle-sandbox-btn hud-interactive"
                onClick={onToggleSandbox}
              >
                <SlidersHorizontal size={14} />
                Threat Sandbox
              </button>
            )}

            {showSandbox && (
              <div className="glass-panel sandbox-panel hud-interactive">
                <div className="card-header">
                  <span className="eyebrow">ML Threat Sandbox</span>
                  <button
                    className="icon-btn"
                    aria-label="Collapse sandbox"
                    onClick={onToggleSandbox}
                  >
                    <X size={14} />
                  </button>
                </div>

                {/* Compact NEO filter integrated right inside Asteroids mode */}
                <div className="neo-filter-row">
                  <button
                    className={`filter-btn ${neoFilter === 'all' ? 'active' : ''}`}
                    onClick={() => onChangeNeoFilter('all')}
                  >
                    All {totalAsteroids}
                  </button>
                  <button
                    className={`filter-btn hazard-filter ${neoFilter === 'hazardous' ? 'active' : ''}`}
                    onClick={() => onChangeNeoFilter('hazardous')}
                  >
                    {hazardousCount} Hazardous
                  </button>
                </div>

                {/* 1-click real-world Threat Sandbox presets */}
                <div className="preset-grid">
                  {SANDBOX_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      className="preset-btn"
                      onClick={() => onChangeSandbox(preset.params)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="divider" />

                <div className="slider-group">
                  <div className="slider-head">
                    <span className="slider-name">Diameter</span>
                    <span className="slider-readout">{sandbox.diameterM.toFixed(0)} m</span>
                  </div>
                  <input
                    className="hud-slider"
                    type="range"
                    min={10}
                    max={1500}
                    step={5}
                    value={sandbox.diameterM}
                    onChange={(e) =>
                      onChangeSandbox({ ...sandbox, diameterM: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="slider-group">
                  <div className="slider-head">
                    <span className="slider-name">Relative Velocity</span>
                    <span className="slider-readout">
                      {Math.round(sandbox.velocityKmh).toLocaleString()} km/h
                    </span>
                  </div>
                  <input
                    className="hud-slider"
                    type="range"
                    min={5000}
                    max={150000}
                    step={500}
                    value={sandbox.velocityKmh}
                    onChange={(e) =>
                      onChangeSandbox({ ...sandbox, velocityKmh: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="slider-group">
                  <div className="slider-head">
                    <span className="slider-name">Miss Distance</span>
                    <span className="slider-readout">
                      {(sandbox.missDistanceKm / 1_000_000).toFixed(1)}M km
                    </span>
                  </div>
                  <input
                    className="hud-slider"
                    type="range"
                    min={500000}
                    max={75000000}
                    step={250000}
                    value={sandbox.missDistanceKm}
                    onChange={(e) =>
                      onChangeSandbox({ ...sandbox, missDistanceKm: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="divider" />

                <div className={`verdict-box ${isSandboxHazard ? 'hazard' : 'safe'}`}>
                  <div className="verdict-row">
                    <span className={`verdict-text ${isSandboxHazard ? 'hazard' : 'safe'}`}>
                      {isSandboxHazard ? 'POTENTIALLY HAZARDOUS' : 'SAFE PASSAGE'}
                    </span>
                    <span className="verdict-prob">
                      {(sandboxHazardProb * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="prob-bar">
                    <div
                      className={`prob-bar-fill ${isSandboxHazard ? 'hazard' : 'safe'}`}
                      style={{ width: `${Math.max(sandboxHazardProb * 100, 2)}%` }}
                    />
                  </div>
                </div>

                <div className="telemetry-grid">
                  <div>
                    <div className="metric-label">Impact Energy</div>
                    <div className="metric-value">{formatMegatons(impact.energyMegatons)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Est. Crater</div>
                    <div className="metric-value">
                      {impact.likelyAirburst
                        ? 'Airburst'
                        : `${impact.craterDiameterKm.toFixed(1)} km`}
                    </div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-label">Real-World Scale</div>
                    <div className="metric-value" style={{ color: '#f4c77b', fontSize: '0.78rem' }}>
                      {energyComparison}
                    </div>
                  </div>
                </div>

                {impactPhase === 'impacted' && (
                  <div className="impact-alert">
                    Surface impact simulated &mdash; {energyComparison}.
                  </div>
                )}

                {deflectionResult && (
                  <div className="deflect-result">
                    <div className="deflect-title">DART KINETIC NUDGE APPLIED</div>
                    <div className="deflect-line">
                      Miss distance:{' '}
                      <strong>
                        {(deflectionResult.prevMissKm / 1_000_000).toFixed(1)}M &rarr;{' '}
                        {(deflectionResult.newMissKm / 1_000_000).toFixed(1)}M km
                      </strong>{' '}
                      (+{(deflectionResult.deltaMissKm / 1_000_000).toFixed(1)}M)
                    </div>
                    <div className="deflect-line">
                      Velocity shift:{' '}
                      <strong>{deflectionResult.deltaVelocityKmh.toLocaleString()} km/h</strong>
                    </div>
                    <div className="deflect-line">
                      ML class:{' '}
                      <strong
                        style={{
                          color: deflectionResult.flipped
                            ? '#66f0c2'
                            : deflectionResult.newHazard
                            ? '#ff9c92'
                            : '#9ee4f5',
                        }}
                      >
                        {deflectionResult.flipped
                          ? 'FLIPPED: HAZARD → SAFE'
                          : deflectionResult.newHazard
                          ? 'STILL HAZARDOUS'
                          : 'REMAINS SAFE'}
                      </strong>{' '}
                      ({(deflectionResult.prevProb * 100).toFixed(1)}% &rarr;{' '}
                      {(deflectionResult.newProb * 100).toFixed(1)}%)
                    </div>
                  </div>
                )}

                <button className="focus-btn" onClick={() => onJump('sandbox')}>
                  <Crosshair size={13} />
                  Focus Sandbox in 3D
                </button>

                <div className="sandbox-actions" style={{ marginTop: 8 }}>
                  {impactPhase === 'idle' ? (
                    <button
                      className="focus-btn impact-btn"
                      style={{ marginTop: 0 }}
                      onClick={onSimulateImpact}
                    >
                      <Flame size={13} />
                      Simulate Impact
                    </button>
                  ) : (
                    <button
                      className="focus-btn"
                      style={{ marginTop: 0 }}
                      onClick={onResetImpact}
                    >
                      <RotateCcw size={13} />
                      {impactPhase === 'approaching' ? 'Incoming...' : 'Reset'}
                    </button>
                  )}

                  <button
                    className="focus-btn deflect-btn"
                    style={{ marginTop: 0 }}
                    onClick={deflectionResult ? onResetImpact : onTestDeflection}
                  >
                    {deflectionResult ? (
                      <>
                        <RotateCcw size={13} />
                        Reset
                      </>
                    ) : (
                      <>
                        <Shield size={13} />
                        Test Deflection
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Minimal Welcome Action Prompt (disappears on click, Tour, or any Focus Mode) */}
        {showWelcome && (
          <div className="welcome-wrap">
            <div className="glass-panel welcome-card hud-interactive">
              <div className="eyebrow">OrbitalGuard Observatory</div>
              <div className="welcome-hero-badge">
                155 Live NASA NEOs &bull; ML Hazard Predictor &bull; Real JPL Spacecraft
              </div>
              <div className="welcome-actions">
                <button
                  className="focus-btn welcome-primary"
                  onClick={() => {
                    onDismissWelcome();
                    onStartTour();
                  }}
                >
                  <Compass size={13} />
                  Start Guided Tour
                </button>
                <button className="focus-btn welcome-tour" onClick={onDismissWelcome}>
                  Explore
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Segmented Focus Mode Dock + Ecliptic/Helix Toggle + Minimal Time Pill */}
        <div className="bottom-bar dock-bar">
          <div className="glass-panel filter-toggle hud-interactive">
            <button
              className={`filter-btn ${viewMode === 'ecliptic' ? 'active' : ''}`}
              onClick={() => onChangeViewMode('ecliptic')}
            >
              Ecliptic
            </button>
            <button
              className={`filter-btn helix-btn ${viewMode === 'helix' ? 'active' : ''}`}
              onClick={() => onChangeViewMode('helix')}
            >
              Galactic Helix
            </button>
          </div>

          <div className="glass-panel mode-dock hud-interactive">
            {FOCUS_MODES.map(({ id, label, icon: Icon }) => {
              const isActive = activeModes.includes(id);
              return (
                <button
                  key={id}
                  className={`dock-btn ${isActive ? 'active' : ''}`}
                  onClick={() => onToggleMode(id)}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                  {isActive && <span className="dock-dot" />}
                </button>
              );
            })}
            <span className="dock-divider" />
            <span className="dock-count" title="Combine up to 2 modes">
              Modes: {activeModes.length}/2
            </span>
            <button className="dock-btn reset-btn" onClick={onResetView}>
              <RotateCcw size={13} />
              <span>Reset View</span>
            </button>
          </div>

          <div className="glass-panel filter-toggle hud-interactive">
            <button
              className={`filter-btn time-play-btn ${!isPlaying ? 'paused' : 'active'}`}
              aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
              onClick={onTogglePlay}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            </button>
            {([1, 5, 20] as const).map((speed) => (
              <button
                key={speed}
                className={`filter-btn ${simSpeed === speed ? 'active' : ''}`}
                onClick={() => onChangeSimSpeed(speed)}
              >
                {speed}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Global Search Palette (Ctrl+K) */}
      {searchOpen && (
        <div className="modal-backdrop search-backdrop" onClick={() => setSearchOpen(false)}>
          <div className="search-modal" onClick={(e) => e.stopPropagation()}>
            <div className="search-input-row">
              <Search size={15} color="#8a99b3" />
              <input
                ref={inputRef}
                className="search-input"
                type="text"
                placeholder="Search planets, moons, spacecraft, or NASA asteroids..."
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
                    commitSearchSelection(filteredEntries[activeIdx]);
                  }
                }}
              />
              <button
                className="icon-btn"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
              >
                <X size={14} />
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
                    onClick={() => commitSearchSelection(entry)}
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

      {/* Model Report Card Modal */}
      {reportOpen && metrics && (
        <div className="modal-backdrop" onClick={() => onToggleReport(false)}>
          <div className="report-modal" onClick={(e) => e.stopPropagation()}>
            <div className="card-header" style={{ marginBottom: 4 }}>
              <div>
                <div className="eyebrow">scikit-learn RandomForestClassifier &middot; 100 Trees</div>
                <h2 className="asteroid-name" style={{ fontSize: '1.25rem', marginTop: 4 }}>
                  Model Report Card
                </h2>
              </div>
              <button
                className="icon-btn"
                aria-label="Close report card"
                onClick={() => onToggleReport(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="kpi-grid">
              <div className="kpi-box">
                <div className="eyebrow">Accuracy</div>
                <div className="kpi-num">{(metrics.accuracy * 100).toFixed(1)}%</div>
                <div className="kpi-sub">{metrics.test_rows} test rows</div>
              </div>
              <div className="kpi-box">
                <div className="eyebrow">Hazard Recall</div>
                <div className="kpi-num">{(metrics.hazardous_recall * 100).toFixed(0)}%</div>
                <div className="kpi-sub">
                  {metrics.confusion_matrix[1][1]} of{' '}
                  {metrics.confusion_matrix[1][0] + metrics.confusion_matrix[1][1]} caught
                </div>
              </div>
              <div className="kpi-box">
                <div className="eyebrow">Precision</div>
                <div className="kpi-num">{(metrics.hazardous_precision * 100).toFixed(0)}%</div>
                <div className="kpi-sub">{metrics.confusion_matrix[0][1]} false positive(s)</div>
              </div>
              <div className="kpi-box">
                <div className="eyebrow">PHA Share</div>
                <div className="kpi-num">
                  {((metrics.hazardous_count / metrics.total_rows) * 100).toFixed(1)}%
                </div>
                <div className="kpi-sub">
                  {metrics.hazardous_count} / {metrics.total_rows} objects
                </div>
              </div>
            </div>

            <div className="report-split">
              <div>
                <div className="eyebrow">Confusion Matrix (Held-Out Test Set)</div>
                <div className="cm-grid">
                  <div />
                  <div className="cm-axis">Pred Safe</div>
                  <div className="cm-axis">Pred Hazard</div>

                  <div className="cm-axis" style={{ textAlign: 'right', paddingRight: 6 }}>
                    Actual Safe
                  </div>
                  <div className="cm-cell cm-cell-strong">
                    <div className="cm-num">{metrics.confusion_matrix[0][0]}</div>
                    <div className="cm-tag">TN</div>
                  </div>
                  <div className="cm-cell cm-cell-warn">
                    <div className="cm-num">{metrics.confusion_matrix[0][1]}</div>
                    <div className="cm-tag">FP</div>
                  </div>

                  <div className="cm-axis" style={{ textAlign: 'right', paddingRight: 6 }}>
                    Actual Hazard
                  </div>
                  <div className="cm-cell cm-cell-warn">
                    <div className="cm-num">{metrics.confusion_matrix[1][0]}</div>
                    <div className="cm-tag">FN</div>
                  </div>
                  <div className="cm-cell cm-cell-strong">
                    <div className="cm-num">{metrics.confusion_matrix[1][1]}</div>
                    <div className="cm-tag">TP</div>
                  </div>
                </div>
              </div>

              <div>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  Feature Importances
                </div>
                {[
                  ['Avg Diameter (m)', metrics.feature_importances.estimated_diameter_avg_m ?? 0],
                  ['Relative Velocity (km/h)', metrics.feature_importances.relative_velocity_kmh ?? 0],
                  ['Miss Distance (km)', metrics.feature_importances.miss_distance_km ?? 0],
                ].map(([label, val]) => (
                  <div key={label as string} className="imp-row">
                    <div className="imp-head">
                      <span>{label}</span>
                      <span style={{ fontFamily: 'var(--mono)', color: 'var(--cyan)' }}>
                        {((val as number) * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="imp-track">
                      <div
                        className="imp-fill"
                        style={{ width: `${(val as number) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}

                <div className="footnote" style={{ marginTop: 12 }}>
                  Because only{' '}
                  {((metrics.hazardous_count / metrics.total_rows) * 100).toFixed(1)}% of NeoWs
                  objects are hazardous, accuracy alone is misleading. Using{' '}
                  <code>stratify=y</code> and <code>class_weight=&quot;balanced&quot;</code>{' '}
                  prioritizes catching rare hazardous objects (
                  {(metrics.hazardous_recall * 100).toFixed(0)}% recall) over defaulting to the
                  safe majority class.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
