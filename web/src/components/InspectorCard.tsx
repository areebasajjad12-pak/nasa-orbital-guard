import { useEffect, useState } from 'react';
import { Radar, X } from 'lucide-react';
import {
  fetchNasaImage,
  getCachedNasaImage,
  type NasaImageResult,
  type NasaPhotoRequest,
} from '../services/nasaImages';

export interface InspectorData {
  category: string;
  title: string;
  badge?: { label: string; tone: 'safe' | 'hazard' | 'amber' | 'neutral' };
  whatIsIt: string;
  whenLabel?: string;
  whenDiscovered: string;
  doingNow: string;
  photoRequest: NasaPhotoRequest;
}

interface InspectorCardProps {
  data: InspectorData;
  onClose: () => void;
}

export function InspectorCard({ data, onClose }: InspectorCardProps) {
  const req = data.photoRequest;
  const cached = getCachedNasaImage(req.cacheKey);
  const [photoState, setPhotoState] = useState<{
    key: string;
    loading: boolean;
    image: NasaImageResult | null;
    failed: boolean;
  }>({
    key: req.cacheKey,
    loading: cached === undefined,
    image: cached ?? null,
    failed: false,
  });

  useEffect(() => {
    const hit = getCachedNasaImage(req.cacheKey);
    if (hit !== undefined) {
      setPhotoState({ key: req.cacheKey, loading: false, image: hit, failed: false });
      return;
    }

    let cancelled = false;
    setPhotoState({ key: req.cacheKey, loading: true, image: null, failed: false });
    fetchNasaImage(req).then((res) => {
      if (cancelled) return;
      setPhotoState({ key: req.cacheKey, loading: false, image: res, failed: false });
    });

    return () => {
      cancelled = true;
    };
  }, [req.cacheKey, req.kind, req.id, req.name]);

  const showLoading = photoState.loading || photoState.key !== req.cacheKey;
  const showFallback = !showLoading && (!photoState.image || photoState.failed);

  return (
    <div className="glass-panel inspector-card hud-interactive">
      <div className="card-header" style={{ marginBottom: 4 }}>
        <span className="eyebrow">{data.category}</span>
        <button className="icon-btn" aria-label="Close inspector" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <div className="inspector-title-row">
        <h2 className="inspector-title">{data.title}</h2>
        {data.badge && (
          <span className={`inspector-badge tone-${data.badge.tone}`}>{data.badge.label}</span>
        )}
      </div>

      <div className="inspector-sections">
        <div className="inspector-section">
          <div className="inspector-q">What is it?</div>
          <div className="inspector-a">{data.whatIsIt}</div>
        </div>

        <div className="inspector-section">
          <div className="inspector-q">
            {data.whenLabel ?? 'When did it come / get discovered?'}
          </div>
          <div className="inspector-a">{data.whenDiscovered}</div>
        </div>

        <div className="inspector-section">
          <div className="inspector-q">What is it doing right now?</div>
          <div className="inspector-a inspector-mono">{data.doingNow}</div>
        </div>

        <div className="inspector-section" style={{ borderBottom: 'none', paddingBottom: 0 }}>
          <div className="inspector-q" style={{ marginBottom: 7 }}>
            How NASA sees it
          </div>
          {showLoading ? (
            <div className="photo-skeleton" />
          ) : showFallback ? (
            <div className="photo-fallback" style={{ minHeight: 112 }}>
              <Radar size={18} color="#7d90ad" />
              <div className="photo-fallback-text">
                No direct optical image archived &mdash; tracked via JPL radar &amp; orbital telemetry.
              </div>
            </div>
          ) : (
            <>
              <div className="photo-frame">
                <img
                  src={photoState.image!.url}
                  alt={photoState.image!.title}
                  loading="lazy"
                  onError={() => setPhotoState((prev) => ({ ...prev, failed: true }))}
                />
              </div>
              <div className="photo-caption">{photoState.image!.caption}</div>
              <div className="photo-credit">Credit: {photoState.image!.credit}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
