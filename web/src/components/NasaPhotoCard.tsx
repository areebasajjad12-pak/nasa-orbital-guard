import { useEffect, useState } from 'react';
import { Radar } from 'lucide-react';
import {
  fetchNasaImage,
  getCachedNasaImage,
  type NasaImageResult,
  type NasaPhotoRequest,
} from '../services/nasaImages';

interface NasaPhotoCardProps {
  request: NasaPhotoRequest;
}

export function NasaPhotoCard({ request }: NasaPhotoCardProps) {
  const cached = getCachedNasaImage(request.cacheKey);
  const [state, setState] = useState<{
    key: string;
    loading: boolean;
    image: NasaImageResult | null;
    imgError: boolean;
  }>({
    key: request.cacheKey,
    loading: cached === undefined,
    image: cached ?? null,
    imgError: false,
  });

  useEffect(() => {
    const hit = getCachedNasaImage(request.cacheKey);
    if (hit !== undefined) {
      setState({
        key: request.cacheKey,
        loading: false,
        image: hit,
        imgError: false,
      });
      return;
    }

    let cancelled = false;
    setState({ key: request.cacheKey, loading: true, image: null, imgError: false });

    fetchNasaImage(request).then((res) => {
      if (cancelled) return;
      setState({
        key: request.cacheKey,
        loading: false,
        image: res,
        imgError: false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [request.cacheKey, request.kind, request.id, request.name]);

  const showLoading = state.loading || state.key !== request.cacheKey;
  const showFallback = !showLoading && (!state.image || state.imgError);

  return (
    <div className="glass-panel photo-card hud-interactive">
      <div className="eyebrow" style={{ marginBottom: 8 }}>
        NASA Image Archive
      </div>

      {showLoading ? (
        <>
          <div className="photo-skeleton" />
          <div className="photo-skeleton-line" />
        </>
      ) : showFallback ? (
        <div className="photo-fallback">
          <Radar size={20} color="#7d90ad" />
          <div className="photo-fallback-text">
            No direct optical image archived &mdash; tracked via JPL radar &amp; orbital telemetry.
          </div>
        </div>
      ) : (
        <>
          <div className="photo-frame">
            <img
              src={state.image!.url}
              alt={state.image!.title}
              loading="lazy"
              onError={() => setState((prev) => ({ ...prev, imgError: true }))}
            />
          </div>
          <div className="photo-caption">{state.image!.caption}</div>
          <div className="photo-credit">Credit: {state.image!.credit}</div>
        </>
      )}
    </div>
  );
}
