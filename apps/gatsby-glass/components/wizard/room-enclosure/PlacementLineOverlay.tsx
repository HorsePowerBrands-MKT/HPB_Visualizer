'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import type {
  RoomEnclosurePlacementMode,
  RoomEnclosurePlacementPath,
  RoomEnclosurePlacementPoint,
} from '../../../lib/room-enclosure';
import {
  clampUnit,
  pointDistance,
  placementWallCount,
  isPlacementPathComplete,
  isOpeningSpanComplete,
  MIN_SEGMENT_LENGTH,
  MAX_PLACEMENT_OPENINGS,
} from '../../../lib/room-enclosure';

const DISPLAY_LINE_COLOR = '#e4bf6e';
const DISPLAY_LINE_HALO = '#0a0a0a';
const DISPLAY_LINE_HALO_OPACITY = 0.55;

interface PlacementLineOverlayProps {
  previewUrl: string;
  mode: RoomEnclosurePlacementMode;
  openings: RoomEnclosurePlacementPath[];
  footprintPath: RoomEnclosurePlacementPath | null;
  /** First corner of an opening span that still needs its second tap. */
  draftPoint: RoomEnclosurePlacementPoint | null;
  onDraftPointChange: (point: RoomEnclosurePlacementPoint | null) => void;
  onOpeningsChange: (openings: RoomEnclosurePlacementPath[]) => void;
  onFootprintPathChange: (path: RoomEnclosurePlacementPath | null) => void;
  hint: string;
}

interface RenderedRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface PointerDown {
  point: RoomEnclosurePlacementPoint;
  clientX: number;
  clientY: number;
  moved: boolean;
}

const TAP_SLOP_PX = 6;

export const PlacementLineOverlay: React.FC<PlacementLineOverlayProps> = ({
  previewUrl,
  mode,
  openings,
  footprintPath,
  draftPoint,
  onDraftPointChange,
  onOpeningsChange,
  onFootprintPathChange,
  hint,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [draftFootprint, setDraftFootprint] = useState<RoomEnclosurePlacementPath | null>(null);
  /** Live preview of an opening span while it is being dragged. */
  const [dragSpan, setDragSpan] = useState<RoomEnclosurePlacementPath | null>(null);
  const downRef = useRef<PointerDown | null>(null);

  const isFootprint = mode === 'room_footprint';
  const footprintPoints = footprintPath?.points ?? [];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setNatural({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = previewUrl;
    return () => {
      cancelled = true;
    };
  }, [previewUrl]);

  const rect: RenderedRect | null =
    natural && box.width > 0 && box.height > 0
      ? (() => {
          const scale = Math.min(box.width / natural.width, box.height / natural.height);
          const width = natural.width * scale;
          const height = natural.height * scale;
          return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
        })()
      : null;

  const toImagePoint = useCallback(
    (e: React.PointerEvent): RoomEnclosurePlacementPoint | null => {
      const el = containerRef.current;
      if (!el || !rect) return null;
      const bounds = el.getBoundingClientRect();
      return {
        x: clampUnit((e.clientX - bounds.left - rect.left) / rect.width),
        y: clampUnit((e.clientY - bounds.top - rect.top) / rect.height),
      };
    },
    [rect]
  );

  const addOpening = (first: RoomEnclosurePlacementPoint, second: RoomEnclosurePlacementPoint) => {
    if (pointDistance(first, second) < MIN_SEGMENT_LENGTH) return false;
    if (openings.length >= MAX_PLACEMENT_OPENINGS) return false;
    onOpeningsChange([...openings, { points: [first, second] }]);
    return true;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = toImagePoint(e);
    if (!p) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    downRef.current = { point: p, clientX: e.clientX, clientY: e.clientY, moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const down = downRef.current;
    if (!down) return;
    if (!down.moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > TAP_SLOP_PX) {
      down.moved = true;
    }
    if (isFootprint) {
      if (down.moved && footprintPoints.length === 0) {
        const p = toImagePoint(e);
        if (p) setDraftFootprint({ points: [down.point, p] });
      }
      return;
    }
    // A drag draws a whole span, unless a first corner was already tapped.
    if (down.moved && !draftPoint && openings.length < MAX_PLACEMENT_OPENINGS) {
      const p = toImagePoint(e);
      if (p) setDragSpan({ points: [down.point, p] });
    }
  };

  const finishPointer = (e: React.PointerEvent) => {
    const down = downRef.current;
    if (!down) return;
    downRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraftFootprint(null);
    setDragSpan(null);
    const p = toImagePoint(e) ?? down.point;

    if (isFootprint) {
      if (footprintPoints.length === 0 && down.moved) {
        if (pointDistance(down.point, p) >= MIN_SEGMENT_LENGTH) {
          onFootprintPathChange({ points: [down.point, p] });
        }
        return;
      }
      const last = footprintPoints[footprintPoints.length - 1];
      if (!last || pointDistance(last, p) >= MIN_SEGMENT_LENGTH) {
        onFootprintPathChange({ points: [...footprintPoints, p] });
      }
      return;
    }

    if (draftPoint) {
      if (addOpening(draftPoint, p)) onDraftPointChange(null);
    } else if (down.moved) {
      addOpening(down.point, p);
    } else if (openings.length < MAX_PLACEMENT_OPENINGS) {
      onDraftPointChange(p);
    }
  };

  const clearActive = () => {
    onDraftPointChange(null);
    setDragSpan(null);
    setDraftFootprint(null);
    if (isFootprint) {
      onFootprintPathChange(null);
    } else {
      onOpeningsChange([]);
    }
  };

  const undoCorner = () => {
    if (isFootprint) {
      onFootprintPathChange(
        footprintPoints.length <= 1 ? null : { points: footprintPoints.slice(0, -1) }
      );
      return;
    }
    if (draftPoint) {
      onDraftPointChange(null);
      return;
    }
    onOpeningsChange(openings.slice(0, -1));
  };

  const pathsToRender: RoomEnclosurePlacementPath[] = isFootprint
    ? [draftFootprint ?? footprintPath].filter((x): x is RoomEnclosurePlacementPath => !!x && x.points.length > 0)
    : [
        ...openings,
        ...(draftPoint ? [{ points: [draftPoint] }] : []),
        ...(dragSpan ? [dragSpan] : []),
      ];

  const footprintComplete = isPlacementPathComplete(footprintPath);
  const openingInProgress = !isFootprint && (draftPoint !== null || dragSpan !== null);
  const canAddOpening =
    !isFootprint &&
    !openingInProgress &&
    openings.length > 0 &&
    openings.length < MAX_PLACEMENT_OPENINGS &&
    isOpeningSpanComplete(openings[openings.length - 1]);

  const hintText =
    isFootprint && footprintPoints.length === 0
      ? hint
      : !isFootprint && openings.length === 0 && !openingInProgress
        ? hint
        : openingInProgress
          ? 'Tap the second corner across the opening to finish this span'
          : canAddOpening
            ? 'Tap Add another opening or continue — each opening is two taps across the doorway'
            : null;

  const wallLabel = isFootprint
    ? footprintComplete
      ? `${placementWallCount(footprintPath)} ${placementWallCount(footprintPath) === 1 ? 'wall' : 'walls'}`
      : null
    : openings.length > 0
      ? `${openings.length} opening${openings.length === 1 ? '' : 's'}`
      : null;

  const renderPolyline = (path: RoomEnclosurePlacementPath, key: string) => {
    if (!rect || path.points.length === 0) return null;
    const pts = path.points;
    return (
      <g key={key}>
        {pts.length >= 2 && (
          <>
            <polyline
              points={pts.map((pt) => `${pt.x * rect.width},${pt.y * rect.height}`).join(' ')}
              fill="none"
              stroke={DISPLAY_LINE_HALO}
              strokeOpacity={DISPLAY_LINE_HALO_OPACITY}
              strokeWidth={8}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={pts.map((pt) => `${pt.x * rect.width},${pt.y * rect.height}`).join(' ')}
              fill="none"
              stroke={DISPLAY_LINE_COLOR}
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              data-testid="placement-path"
            />
          </>
        )}
        {pts.map((pt, i) => (
          <circle
            key={i}
            cx={pt.x * rect.width}
            cy={pt.y * rect.height}
            r={7}
            fill={DISPLAY_LINE_COLOR}
            stroke={DISPLAY_LINE_HALO}
            strokeOpacity={DISPLAY_LINE_HALO_OPACITY}
            strokeWidth={2}
            data-testid="placement-point"
          />
        ))}
      </g>
    );
  };

  const hasAnyMarkup = pathsToRender.length > 0;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-[5] touch-none select-none cursor-crosshair"
      role="application"
      aria-label="Mark where the glass should go on your photo"
      data-testid="placement-overlay"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishPointer}
      onPointerCancel={finishPointer}
    >
      {rect && hasAnyMarkup && (
        <svg
          className="absolute pointer-events-none"
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
          viewBox={`0 0 ${rect.width} ${rect.height}`}
          aria-hidden="true"
        >
          {pathsToRender.map((path, i) => renderPolyline(path, `path-${i}`))}
        </svg>
      )}

      {hintText && (
        <div className="absolute inset-x-0 bottom-4 flex justify-center pointer-events-none px-4">
          <span className="inline-flex items-center gap-2 px-3 py-1.5 bg-black/75 border border-brand-gold/60 text-brand-gold text-xs md:text-sm font-medium text-center">
            <span
              className="inline-block w-5 h-0.5 rounded-full"
              style={{ background: DISPLAY_LINE_COLOR }}
              aria-hidden="true"
            />
            {hintText}
          </span>
        </div>
      )}

      {(hasAnyMarkup || canAddOpening) && (
        <div
          className="absolute bottom-4 left-4 flex flex-wrap items-center gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {canAddOpening && (
            <span className="inline-flex items-center px-2.5 py-1.5 bg-black/75 border border-brand-gold/40 text-brand-gold/90 text-xs font-medium">
              Add another opening — tap two corners
            </span>
          )}
          <button
            type="button"
            onClick={undoCorner}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/75 border border-white/30 text-white/80 hover:text-white hover:border-brand-gold/60 text-xs font-medium transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={clearActive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/75 border border-white/30 text-white/80 hover:text-white hover:border-brand-gold/60 text-xs font-medium transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </button>
          {wallLabel && (
            <span
              className="inline-flex items-center px-2.5 py-1.5 bg-black/75 border border-brand-gold/60 text-brand-gold text-xs font-medium"
              data-testid="placement-wall-count"
            >
              {wallLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
};