import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HudOverlay, type SearchSelection } from './components/HudOverlay';
import { SpaceScene } from './components/SpaceScene';
import { predictHazardProbability } from './lib/ml';
import type {
  Asteroid,
  CameraTargetMode,
  DeflectionResult,
  FocusMode,
  LayerVisibility,
  ModelPayload,
  NeoFilterMode,
  PlanetaryAsteroid,
  SandboxParams,
  ViewReferenceMode,
} from './types';

interface TourStep {
  title: string;
  caption: string;
  durationMs: number;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: 'Solar System Overview',
    caption: 'Sun, all 8 planets, and subtle orbital paths.',
    durationMs: 5000,
  },
  {
    title: 'Jupiter & Trojan Clusters',
    caption: 'Gas giant shepherd with Galilean moons and L4/L5 Trojan swarms.',
    durationMs: 5500,
  },
  {
    title: 'Main Asteroid Belt',
    caption: 'Over 1,100 instanced rocky bodies orbiting between Mars and Jupiter.',
    durationMs: 5000,
  },
  {
    title: 'Earth Defense Perimeter',
    caption: 'Blue Marble Earth, Moon, active spacecraft, and 155 live NASA NEOs.',
    durationMs: 5000,
  },
  {
    title: 'Closest Hazardous NEO',
    caption: 'Focused flyby of the nearest NASA-flagged potentially hazardous asteroid.',
    durationMs: 6500,
  },
];

export default function App() {
  const [asteroids, setAsteroids] = useState<Asteroid[]>([]);
  const [planetaryAsteroids, setPlanetaryAsteroids] = useState<PlanetaryAsteroid[]>([]);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Calm default landing view: zero active focus modes, Galactic Helix motion enabled.
  const [activeModes, setActiveModes] = useState<FocusMode[]>([]);
  const [viewMode, setViewMode] = useState<ViewReferenceMode>('helix');
  const [neoFilter, setNeoFilter] = useState<NeoFilterMode>('all');

  const [isPlaying, setIsPlaying] = useState(true);
  const [simSpeed, setSimSpeed] = useState<1 | 5 | 20>(1);

  const [selectedAsteroid, setSelectedAsteroid] = useState<Asteroid | null>(null);
  const [selectedPlanetaryAsteroid, setSelectedPlanetaryAsteroid] =
    useState<PlanetaryAsteroid | null>(null);
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [selectedMoonId, setSelectedMoonId] = useState<string | null>(null);
  const [selectedCraftId, setSelectedCraftId] = useState<string | null>(null);

  const [cameraMode, setCameraMode] = useState<CameraTargetMode>('solar');
  const [cameraTrigger, setCameraTrigger] = useState(0);

  const [sandboxCollapsed, setSandboxCollapsed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const [impactTrigger, setImpactTrigger] = useState(0);
  const [impactPhase, setImpactPhase] = useState<'idle' | 'approaching' | 'impacted'>('idle');
  const [deflectionResult, setDeflectionResult] = useState<DeflectionResult | null>(null);
  const preDeflectSandboxRef = useRef<SandboxParams | null>(null);

  const [tourActive, setTourActive] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

  const [sandbox, setSandbox] = useState<SandboxParams>({
    diameterM: 280,
    velocityKmh: 62000,
    missDistanceKm: 18000000,
  });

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

    const showWelcome =
    !welcomeDismissed &&
    activeModes.length === 0 &&
    !selectedBodyId &&
    !selectedMoonId &&
    !selectedAsteroid &&
    !selectedPlanetaryAsteroid &&
    !selectedCraftId &&
    !tourActive &&
    !reportOpen;

  return () => {
      active = false;
    };
  }, []);

  const showAsteroids = activeModes.includes('asteroids');
  const showSatellites = activeModes.includes('satellites');
  const showMagnetic = activeModes.includes('magnetic');

  const layers: LayerVisibility = useMemo(
    () => ({
      belts: showAsteroids,
      moons: true, // Major moons always remain visible in the default Solar System view
      satellites: showSatellites,
      labels: activeModes.length > 0,
    }),
    [showAsteroids, showSatellites, activeModes.length]
  );

  const sandboxHazardProb = useMemo(
    () =>
      predictHazardProbability(
        model,
        sandbox.diameterM,
        sandbox.velocityKmh,
        sandbox.missDistanceKm
      ),
    [model, sandbox.diameterM, sandbox.velocityKmh, sandbox.missDistanceKm]
  );

  const hazardousCount = useMemo(
    () => asteroids.filter((a) => a.is_potentially_hazardous_asteroid).length,
    [asteroids]
  );

  const closestHazardousNeo = useMemo(() => {
    const hazards = asteroids.filter((a) => a.is_potentially_hazardous_asteroid);
    if (hazards.length === 0) return null;
    return hazards.reduce((best, neo) =>
      neo.miss_distance_km < best.miss_distance_km ? neo : best
    );
  }, [asteroids]);

  // Boost base orbital motion noticeably in Galactic Helix mode so spirals and
  // streaks read dramatically within the first 2 seconds of load.
  const timeScale = isPlaying ? simSpeed * (viewMode === 'helix' ? 4.2 : 1) : 0;

  const clearSelection = useCallback(() => {
    setSelectedAsteroid(null);
    setSelectedPlanetaryAsteroid(null);
    setSelectedBodyId(null);
    setSelectedMoonId(null);
    setSelectedCraftId(null);
  }, []);

  const ensureModeActive = useCallback((mode: FocusMode) => {
    setActiveModes((prev) => {
      if (prev.includes(mode)) return prev;
      return prev.length < 2 ? [...prev, mode] : [prev[1], mode];
    });
  }, []);

  const handleToggleFocusMode = (mode: FocusMode) => {
    setWelcomeDismissed(true);
    setTourActive(false);
    setReportOpen(false);
    setActiveModes((prev) => {
      if (prev.includes(mode)) {
        const next = prev.filter((m) => m !== mode);
        if (mode === 'asteroids') {
          setSelectedAsteroid(null);
          setSelectedPlanetaryAsteroid(null);
          setImpactTrigger(0);
          setImpactPhase('idle');
          setDeflectionResult(null);
        }
        if (mode === 'satellites') setSelectedCraftId(null);
        return next;
      }

      const next = prev.length < 2 ? [...prev, mode] : [prev[1], mode];

      // Clear selections belonging to an evicted mode.
      if (prev.length === 2) {
        const evicted = prev[0];
        if (evicted === 'asteroids') {
          setSelectedAsteroid(null);
          setSelectedPlanetaryAsteroid(null);
        }
        if (evicted === 'satellites') setSelectedCraftId(null);
      }

      // Smooth contextual framing when entering a mode.
      if (mode === 'asteroids') {
        setSandboxCollapsed(false);
        if (!selectedBodyId) {
          setCameraMode('earth');
          setCameraTrigger((t) => t + 1);
        }
      } else if (mode === 'magnetic') {
        if (!selectedBodyId) {
          setCameraMode('solar');
          setCameraTrigger((t) => t + 1);
        }
      } else if (mode === 'satellites') {
        if (!selectedBodyId) {
          setCameraMode('earth');
          setCameraTrigger((t) => t + 1);
        }
      }

      return next;
    });
  };

  const handleChangeViewMode = (mode: ViewReferenceMode) => {
    setViewMode(mode);
    if (
      !selectedBodyId &&
      !selectedMoonId &&
      !selectedAsteroid &&
      !selectedPlanetaryAsteroid &&
      !selectedCraftId
    ) {
      setCameraMode('solar');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleResetView = () => {
    setTourActive(false);
    setReportOpen(false);
    setActiveModes([]);
    clearSelection();
    setImpactTrigger(0);
    setImpactPhase('idle');
    setDeflectionResult(null);
    preDeflectSandboxRef.current = null;
    setCameraMode('solar');
    setCameraTrigger((prev) => prev + 1);
  };

  const applyTourStop = useCallback(
    (stepIdx: number) => {
      setReportOpen(false);
      clearSelection();
      if (stepIdx === 0) {
        setActiveModes([]);
        setCameraMode('solar');
      } else if (stepIdx === 1) {
        setActiveModes(['asteroids', 'overview']);
        setSelectedBodyId('jupiter');
        setCameraMode('planet');
      } else if (stepIdx === 2) {
        setActiveModes(['asteroids']);
        setCameraMode('belt');
      } else if (stepIdx === 3) {
        setActiveModes(['asteroids', 'satellites']);
        setCameraMode('earth');
      } else if (stepIdx === 4 && closestHazardousNeo) {
        setActiveModes(['asteroids']);
        setSelectedAsteroid(closestHazardousNeo);
        setCameraMode('asteroid');
      } else {
        setCameraMode('earth');
      }
      setCameraTrigger((prev) => prev + 1);
    },
    [clearSelection, closestHazardousNeo]
  );

  useEffect(() => {
    if (!tourActive) return;
    applyTourStop(tourStepIndex);
    const timeout = window.setTimeout(() => {
      if (tourStepIndex < TOUR_STEPS.length - 1) {
        setTourStepIndex((prev) => prev + 1);
      } else {
        setTourActive(false);
      }
    }, TOUR_STEPS[tourStepIndex].durationMs);
    const showWelcome =
    !welcomeDismissed &&
    activeModes.length === 0 &&
    !selectedBodyId &&
    !selectedMoonId &&
    !selectedAsteroid &&
    !selectedPlanetaryAsteroid &&
    !selectedCraftId &&
    !tourActive &&
    !reportOpen;

  return () => window.clearTimeout(timeout);
  }, [tourActive, tourStepIndex, applyTourStop]);

  const handleStartTour = () => {
    setWelcomeDismissed(true);
    setTourStepIndex(0);
    setTourActive(true);
  };

  const handleSkipTour = () => {
    if (tourStepIndex < TOUR_STEPS.length - 1) {
      setTourStepIndex((prev) => prev + 1);
    } else {
      setTourActive(false);
    }
  };

  const triggerJump = (mode: CameraTargetMode) => {
    setTourActive(false);
    setCameraMode(mode);
    setCameraTrigger((prev) => prev + 1);
    if (mode === 'solar') clearSelection();
  };

  const handleSelectAsteroid = (neo: Asteroid | null) => {
    setTourActive(false);
    clearSelection();
    setSelectedAsteroid(neo);
    if (neo) {
      ensureModeActive('asteroids');
      setCameraMode('asteroid');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectPlanetaryAsteroid = (neo: PlanetaryAsteroid | null) => {
    setTourActive(false);
    clearSelection();
    setSelectedPlanetaryAsteroid(neo);
    if (neo) {
      ensureModeActive('asteroids');
      setCameraMode('planetary-asteroid');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectBody = (bodyId: string | null) => {
    setTourActive(false);
    clearSelection();
    setSelectedBodyId(bodyId);
    if (bodyId) {
      // Keep magnetic mode if already active; otherwise activate Planet Overview.
      if (!activeModes.includes('magnetic')) {
        ensureModeActive('overview');
      }
      setCameraMode('planet');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectMoon = (moonId: string | null) => {
    setTourActive(false);
    clearSelection();
    setSelectedMoonId(moonId);
    if (moonId) {
      setCameraMode('moon');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSelectCraft = (craftId: string | null) => {
    setTourActive(false);
    clearSelection();
    setSelectedCraftId(craftId);
    if (craftId) {
      ensureModeActive('satellites');
      setCameraMode('spacecraft');
      setCameraTrigger((prev) => prev + 1);
    }
  };

  const handleSearchSelect = (selection: SearchSelection) => {
    setReportOpen(false);
    if (selection.kind === 'planet') {
      handleSelectBody(selection.id);
    } else if (selection.kind === 'moon') {
      ensureModeActive('overview');
      handleSelectMoon(selection.id);
    } else if (selection.kind === 'spacecraft') {
      ensureModeActive('satellites');
      handleSelectCraft(selection.id);
    } else if (selection.kind === 'asteroid') {
      ensureModeActive('asteroids');
      setSandboxCollapsed(false);
      if (neoFilter === 'hazardous' && !selection.asteroid.is_potentially_hazardous_asteroid) {
        setNeoFilter('all');
      }
      handleSelectAsteroid(selection.asteroid);
    } else if (selection.kind === 'planetary-asteroid') {
      ensureModeActive('asteroids');
      handleSelectPlanetaryAsteroid(selection.asteroid);
    }
  };

  const handleLoadIntoSandbox = (neo: Asteroid) => {
    setImpactTrigger(0);
    setImpactPhase('idle');
    setDeflectionResult(null);
    preDeflectSandboxRef.current = null;
    ensureModeActive('asteroids');
    setSandbox({
      diameterM: Math.min(1500, Math.max(10, Math.round(neo.estimated_diameter_avg_m))),
      velocityKmh: Math.min(150000, Math.max(5000, Math.round(neo.relative_velocity_kmh))),
      missDistanceKm: Math.min(75000000, Math.max(500000, Math.round(neo.miss_distance_km))),
    });
    setSandboxCollapsed(false);
  };

  const handleChangeSandbox = (next: SandboxParams) => {
    if (impactTrigger !== 0) {
      setImpactTrigger(0);
      setImpactPhase('idle');
    }
    if (deflectionResult) {
      setDeflectionResult(null);
      preDeflectSandboxRef.current = null;
    }
    setSandbox(next);
  };

  const handleSimulateImpact = () => {
    setTourActive(false);
    setDeflectionResult(null);
    preDeflectSandboxRef.current = null;
    setImpactTrigger((prev) => prev + 1);
    setCameraMode('sandbox');
    setCameraTrigger((prev) => prev + 1);
  };

  const handleTestDeflection = () => {
    setTourActive(false);
    setImpactTrigger(0);
    setImpactPhase('idle');
    preDeflectSandboxRef.current = { ...sandbox };

    const sizeFactor = Math.pow(300 / Math.max(40, sandbox.diameterM), 0.7);
    const deltaMissKm = Math.round(
      Math.min(32_000_000, Math.max(4_500_000, 14_000_000 * sizeFactor))
    );
    const deltaVelocityKmh = -Math.round(Math.max(120, Math.min(3500, 950 * sizeFactor)));

    const newParams: SandboxParams = {
      diameterM: sandbox.diameterM,
      velocityKmh: Math.max(5000, sandbox.velocityKmh + deltaVelocityKmh),
      missDistanceKm: Math.min(75_000_000, sandbox.missDistanceKm + deltaMissKm),
    };

    const prevProb = predictHazardProbability(
      model,
      sandbox.diameterM,
      sandbox.velocityKmh,
      sandbox.missDistanceKm
    );
    const newProb = predictHazardProbability(
      model,
      newParams.diameterM,
      newParams.velocityKmh,
      newParams.missDistanceKm
    );
    const prevHazard = prevProb >= 0.5;
    const newHazard = newProb >= 0.5;

    setSandbox(newParams);
    setDeflectionResult({
      prevMissKm: sandbox.missDistanceKm,
      newMissKm: newParams.missDistanceKm,
      deltaMissKm: newParams.missDistanceKm - sandbox.missDistanceKm,
      deltaVelocityKmh,
      prevProb,
      newProb,
      prevHazard,
      newHazard,
      flipped: prevHazard !== newHazard,
    });
    setCameraMode('sandbox');
    setCameraTrigger((prev) => prev + 1);
  };

  const handleResetImpact = () => {
    setImpactTrigger(0);
    setImpactPhase('idle');
    if (preDeflectSandboxRef.current) {
      setSandbox(preDeflectSandboxRef.current);
      preDeflectSandboxRef.current = null;
    }
    setDeflectionResult(null);
  };

  const handleImpactPhaseChange = useCallback((phase: 'idle' | 'approaching' | 'impacted') => {
    setImpactPhase(phase);
  }, []);

  const handleChangeNeoFilter = (filter: NeoFilterMode) => {
    setNeoFilter(filter);
    if (
      filter === 'hazardous' &&
      selectedAsteroid &&
      !selectedAsteroid.is_potentially_hazardous_asteroid
    ) {
      setSelectedAsteroid(null);
    }
  };

  // Global keyboard shortcuts: Space (play/pause), R (reset view), 1-4 (focus modes), Esc (close panel).
  useEffect(() => {
    const modeKeys: Record<string, FocusMode> = {
      '1': 'asteroids',
      '2': 'satellites',
      '3': 'magnetic',
      '4': 'overview',
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleResetView();
      } else if (modeKeys[e.key]) {
        e.preventDefault();
        handleToggleFocusMode(modeKeys[e.key]);
      } else if (e.key === 'Escape') {
        if (reportOpen) {
          setReportOpen(false);
        } else if (tourActive) {
          setTourActive(false);
        } else {
          clearSelection();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (loadError) {
    const showWelcome =
    !welcomeDismissed &&
    activeModes.length === 0 &&
    !selectedBodyId &&
    !selectedMoonId &&
    !selectedAsteroid &&
    !selectedPlanetaryAsteroid &&
    !selectedCraftId &&
    !tourActive &&
    !reportOpen;

  return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#03060c',
          color: '#e6ecf5',
          fontFamily: 'var(--mono)',
          padding: 24,
        }}
      >
        <div>
          <div style={{ color: '#f06558', marginBottom: 8 }}>DATA LOAD ERROR</div>
          <div>{loadError}</div>
          <div style={{ color: '#8a99b3', marginTop: 8 }}>
            Run `python export_web_data.py` to generate web/public data files.
          </div>
        </div>
      </div>
    );
  }

  const showWelcome =
    !welcomeDismissed &&
    activeModes.length === 0 &&
    !selectedBodyId &&
    !selectedMoonId &&
    !selectedAsteroid &&
    !selectedPlanetaryAsteroid &&
    !selectedCraftId &&
    !tourActive &&
    !reportOpen;

  return (
    <div className="app-shell">
      <div className="scene-layer">
        <SpaceScene
          asteroids={asteroids}
          planetaryAsteroids={planetaryAsteroids}
          neoFilter={neoFilter}
          layers={layers}
          viewMode={viewMode}
          showAsteroids={showAsteroids}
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
          sandbox={sandbox}
          sandboxHazardProb={sandboxHazardProb}
          deflected={deflectionResult !== null}
          impactTrigger={impactTrigger}
          onImpactPhaseChange={handleImpactPhaseChange}
          cameraMode={cameraMode}
          cameraTrigger={cameraTrigger}
        />
      </div>

      <HudOverlay
        asteroids={asteroids}
        planetaryAsteroids={planetaryAsteroids}
        totalAsteroids={asteroids.length}
        hazardousCount={hazardousCount}
        activeModes={activeModes}
        onToggleMode={handleToggleFocusMode}
        viewMode={viewMode}
        onChangeViewMode={handleChangeViewMode}
        onResetView={handleResetView}
        neoFilter={neoFilter}
        onChangeNeoFilter={handleChangeNeoFilter}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((prev) => !prev)}
        simSpeed={simSpeed}
        onChangeSimSpeed={setSimSpeed}
        onJump={triggerJump}
        onSearchSelect={handleSearchSelect}
        selectedAsteroid={selectedAsteroid}
        onSelectAsteroid={handleSelectAsteroid}
        onCloseAsteroid={() => setSelectedAsteroid(null)}
        selectedPlanetaryAsteroid={selectedPlanetaryAsteroid}
        onSelectPlanetaryAsteroid={handleSelectPlanetaryAsteroid}
        onClosePlanetaryAsteroid={() => setSelectedPlanetaryAsteroid(null)}
        selectedBodyId={selectedBodyId}
        onSelectBody={handleSelectBody}
        onCloseBody={() => setSelectedBodyId(null)}
        selectedMoonId={selectedMoonId}
        onSelectMoon={handleSelectMoon}
        onCloseMoon={() => setSelectedMoonId(null)}
        selectedCraftId={selectedCraftId}
        onSelectCraft={handleSelectCraft}
        onCloseCraft={() => setSelectedCraftId(null)}
        onLoadIntoSandbox={handleLoadIntoSandbox}
        showSandbox={showAsteroids && !sandboxCollapsed}
        canShowSandboxToggle={showAsteroids && sandboxCollapsed}
        onToggleSandbox={() => setSandboxCollapsed((prev) => !prev)}
        sandbox={sandbox}
        onChangeSandbox={handleChangeSandbox}
        sandboxHazardProb={sandboxHazardProb}
        impactPhase={impactPhase}
        onSimulateImpact={handleSimulateImpact}
        onResetImpact={handleResetImpact}
        deflectionResult={deflectionResult}
        onTestDeflection={handleTestDeflection}
        tourActive={tourActive}
        tourStepIndex={tourStepIndex}
        tourTotalSteps={TOUR_STEPS.length}
        tourTitle={TOUR_STEPS[tourStepIndex].title}
        tourCaption={TOUR_STEPS[tourStepIndex].caption}
        onStartTour={handleStartTour}
        onSkipTour={handleSkipTour}
        onStopTour={() => setTourActive(false)}
        reportOpen={reportOpen}
        onToggleReport={setReportOpen}
        showWelcome={showWelcome}
        onDismissWelcome={() => setWelcomeDismissed(true)}
        metrics={model?.metrics ?? null}
      />
    </div>
  );
}
