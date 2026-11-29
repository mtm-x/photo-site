"use client";

import { ChevronLeft, ChevronRight, Info, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Lightbox from "yet-another-react-lightbox";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import type { ExifData } from "../lib/exif";

export interface Photo {
  id: string;
  url: string;
  thumbUrl?: string;
  heroThumbUrl?: string;
  thumbSrcSet?: string;
  auraUrl?: string;
  publicId?: string;
  width: number;
  height: number;
  alt: string;
  title?: string;
  tags?: string[];
  category?: string;
  dayKey?: string;
  camera?: string;
  exposure?: string;
  captured?: string;
}

interface GalleryProps {
  photos: Photo[];
  lightboxIndex?: number;
  onLightboxIndexChange?: (index: number) => void;
}

type Layout = "mobile" | "tablet" | "desktop";
type Density = "exhibition" | "editorial" | "contact";

const MOBILE_DENSITIES: readonly Density[] = [
  "exhibition",
  "editorial",
  "contact",
];
const DESKTOP_DENSITIES: readonly Density[] = ["editorial", "contact"];

const DENSITY_META: Record<Density, { label: string; hint: string }> = {
  exhibition: { label: "Exhibition view", hint: "Single plate" },
  editorial: { label: "Editorial view", hint: "Justified wall" },
  contact: { label: "Contact sheet", hint: "Overview grid" },
};

/**
 * Pack photos into equal-height justified bands sized by each photo's exact
 * natural aspect ratio, so every frame in a band ends on the same baseline
 * with zero vertical dead space below shorter items.
 */
const DESKTOP_TARGET_RATIO = 2.55;

interface Plate {
  photo: Photo;
  index: number;
  fr: number;
}

interface Band {
  plates: Plate[];
  filler: number;
}

interface TransitionSnapshot {
  anchorPhotoId: string | null;
  anchorViewportY: number;
  wasNearGalleryTop: boolean;
  rects: Map<string, DOMRect>;
}

const ICON = { size: 18, strokeWidth: 1.5, "aria-hidden": true } as const;

function aspectRatio(photo: Photo) {
  return photo.width && photo.height ? photo.width / photo.height : 1.5;
}

function nextDesktopCount(photos: Photo[], cursor: number): number {
  const remaining = photos.length - cursor;
  if (remaining <= 3) return remaining;
  if (remaining === 4) return 2;

  const r0 = aspectRatio(photos[cursor]);
  const r1 = aspectRatio(photos[cursor + 1]);
  const r2 = aspectRatio(photos[cursor + 2]);
  const sum2 = r0 + r1;
  const sum3 = sum2 + r2;

  if (sum2 < 2.0) return 3;
  return Math.abs(sum3 - DESKTOP_TARGET_RATIO) <
    Math.abs(sum2 - DESKTOP_TARGET_RATIO)
    ? 3
    : 2;
}

function contactColumnsFor(layout: Layout): number {
  if (layout === "mobile") return 4;
  if (layout === "tablet") return 5;
  return 6;
}

function buildBands(photos: Photo[], layout: Layout, density: Density): Band[] {
  const bands: Band[] = [];
  let cursor = 0;

  if (density === "contact") {
    const cols = contactColumnsFor(layout);
    while (cursor < photos.length) {
      const slice = photos.slice(cursor, cursor + cols);
      const plates = slice.map((photo, i) => ({
        photo,
        index: cursor + i,
        fr: 1,
      }));
      bands.push({ plates, filler: cols - slice.length });
      cursor += slice.length;
    }
    return bands;
  }

  while (cursor < photos.length) {
    const remaining = photos.length - cursor;
    const targetCount =
      density === "exhibition"
        ? 1
        : layout === "desktop"
          ? nextDesktopCount(photos, cursor)
          : Math.min(2, remaining);

    const slice = photos.slice(cursor, cursor + targetCount);
    const plates = slice.map((photo, i) => ({
      photo,
      index: cursor + i,
      fr: aspectRatio(photo),
    }));

    // Keep an orphan 1-up plate in editorial bands from stretching full-width.
    const needsFiller =
      density === "editorial" &&
      slice.length === 1 &&
      plates[0].fr < (layout === "mobile" ? 1.35 : 1.8);
    bands.push({
      plates,
      filler: needsFiller ? (layout === "mobile" ? 1 : 1.25) : 0,
    });

    cursor += slice.length;
  }

  return bands;
}

const INITIAL_BATCH = 24;
const BATCH_SIZE = 24;
const CONTACT_MIN_BATCH = 60;
const PINCH_HINT_STORAGE_KEY = "gallery-pinch-hint-seen";

function padCounter(value: number, total: number): string {
  const digits = Math.max(2, String(total).length);
  return String(value).padStart(digits, "0");
}

function DensityIcon({ mode }: { mode: Density }) {
  if (mode === "exhibition") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <rect x="2.25" y="3.25" width="11.5" height="9.5" />
      </svg>
    );
  }
  if (mode === "editorial") {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <rect x="2" y="3.25" width="6.75" height="9.5" />
        <rect x="10.75" y="3.25" width="3.25" height="9.5" />
      </svg>
    );
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="3" height="3" />
      <rect x="6.5" y="2" width="3" height="3" />
      <rect x="11" y="2" width="3" height="3" />
      <rect x="2" y="6.5" width="3" height="3" />
      <rect x="6.5" y="6.5" width="3" height="3" />
      <rect x="11" y="6.5" width="3" height="3" />
      <rect x="2" y="11" width="3" height="3" />
      <rect x="6.5" y="11" width="3" height="3" />
      <rect x="11" y="11" width="3" height="3" />
    </svg>
  );
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function Gallery({
  photos,
  lightboxIndex: controlledIndex,
  onLightboxIndexChange,
}: GalleryProps) {
  const [internalIndex, setInternalIndex] = useState(-1);
  const [showExif, setShowExif] = useState(false);
  const [exifCache, setExifCache] = useState<Record<string, ExifData | null>>({});
  const [layout, setLayout] = useState<Layout>("desktop");
  const [userDensity, setUserDensity] = useState<Density | null>(null);
  const [dockVisible, setDockVisible] = useState(false);
  const [pinchHintVisible, setPinchHintVisible] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH);
  const archiveRef = useRef<HTMLElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const transitionRef = useRef<TransitionSnapshot | null>(null);

  const lightboxIndex = controlledIndex ?? internalIndex;
  const setLightboxIndex = onLightboxIndexChange ?? setInternalIndex;
  const isLightboxOpen = lightboxIndex >= 0;

  const availableDensities =
    layout === "mobile" ? MOBILE_DENSITIES : DESKTOP_DENSITIES;
  const defaultDensity: Density =
    layout === "mobile" ? "exhibition" : "editorial";
  const density: Density =
    userDensity && availableDensities.includes(userDensity)
      ? userDensity
      : defaultDensity;

  const densityRef = useRef<Density>(density);
  const availableDensitiesRef = useRef<readonly Density[]>(availableDensities);
  const isLightboxOpenRef = useRef<boolean>(isLightboxOpen);
  useEffect(() => {
    densityRef.current = density;
  }, [density]);
  useEffect(() => {
    availableDensitiesRef.current = availableDensities;
  }, [availableDensities]);
  useEffect(() => {
    isLightboxOpenRef.current = isLightboxOpen;
  }, [isLightboxOpen]);

  const pinchStateRef = useRef({
    active: false,
    startDist: 0,
    didStep: false,
    lockedUntil: 0,
    lastEndedAt: 0,
  });

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 640px)");
    const tabletQuery = window.matchMedia("(max-width: 1100px)");

    const updateLayout = () => {
      if (mobileQuery.matches) {
        setLayout("mobile");
      } else if (tabletQuery.matches) {
        setLayout("tablet");
      } else {
        setLayout("desktop");
      }
    };

    updateLayout();
    mobileQuery.addEventListener("change", updateLayout);
    tabletQuery.addEventListener("change", updateLayout);
    return () => {
      mobileQuery.removeEventListener("change", updateLayout);
      tabletQuery.removeEventListener("change", updateLayout);
    };
  }, []);

  // Show the floating darkroom density dock once the gallery enters the main viewport.
  useEffect(() => {
    const updateVisibility = () => {
      const archive = archiveRef.current;
      if (!archive) return;
      const rect = archive.getBoundingClientRect();
      const next = rect.top <= window.innerHeight * 0.55;
      setDockVisible((prev) => (prev === next ? prev : next));
    };

    const rafId = window.requestAnimationFrame(updateVisibility);
    window.addEventListener("scroll", updateVisibility, { passive: true });
    window.addEventListener("resize", updateVisibility, { passive: true });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", updateVisibility);
      window.removeEventListener("resize", updateVisibility);
    };
  }, []);

  const dismissPinchHint = useCallback(() => {
    setPinchHintVisible(false);
    try {
      window.localStorage.setItem(PINCH_HINT_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  }, []);

  // One-time subtle pinch whisper above the mobile dock on touch devices.
  useEffect(() => {
    if (!dockVisible || isLightboxOpen || layout !== "mobile" || photos.length < 2) {
      return;
    }

    const isTouchDevice =
      window.matchMedia("(pointer: coarse)").matches ||
      navigator.maxTouchPoints > 0;
    if (!isTouchDevice) return;

    try {
      if (window.localStorage.getItem(PINCH_HINT_STORAGE_KEY) === "1") {
        return;
      }
    } catch {
      // Proceed if storage is unavailable.
    }

    const showTimer = window.setTimeout(() => {
      setPinchHintVisible(true);
      try {
        window.localStorage.setItem(PINCH_HINT_STORAGE_KEY, "1");
      } catch {
        // Ignore storage errors.
      }
    }, 380);

    const hideTimer = window.setTimeout(() => {
      setPinchHintVisible(false);
    }, 3580);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [dockVisible, isLightboxOpen, layout, photos.length]);

  const applyDensity = useCallback(
    (nextDensity: Density, focalPoint?: { x: number; y: number }) => {
      dismissPinchHint();
      if (nextDensity === densityRef.current) return;

      const archive = archiveRef.current;
      if (archive) {
        const archiveRect = archive.getBoundingClientRect();
        const wasNearGalleryTop = archiveRect.top > -48;
        const viewportH = window.innerHeight;
        const targetX = focalPoint?.x ?? window.innerWidth * 0.5;
        const targetY = focalPoint?.y ?? viewportH * 0.45;

        let anchorEl: HTMLElement | null = null;
        if (focalPoint) {
          const hit = document.elementFromPoint(focalPoint.x, focalPoint.y);
          anchorEl = hit?.closest<HTMLElement>("[data-photo-id]") ?? null;
        }
        const hasHitAnchor = anchorEl !== null;

        const plateNodes = Array.from(
          archive.querySelectorAll<HTMLElement>("[data-photo-id]"),
        );
        const rects = new Map<string, DOMRect>();
        let closestDist = Number.POSITIVE_INFINITY;

        for (const el of plateNodes) {
          const frame = el.querySelector<HTMLElement>(".plate-frame") ?? el;
          const rect = frame.getBoundingClientRect();
          const id = el.dataset.photoId;
          if (!id) continue;

          if (rect.bottom >= -240 && rect.top <= viewportH + 240) {
            rects.set(id, rect);
          }

          if (!hasHitAnchor && rect.bottom > 0 && rect.top < viewportH) {
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            const dist = Math.hypot(
              (centerX - targetX) * 0.35,
              centerY - targetY,
            );
            if (dist < closestDist) {
              closestDist = dist;
              anchorEl = el;
            }
          }
        }

        const anchorId = anchorEl?.dataset.photoId ?? null;
        const anchorFrame =
          anchorEl?.querySelector<HTMLElement>(".plate-frame") ?? anchorEl;
        const anchorRect = anchorFrame?.getBoundingClientRect();
        const anchorViewportY = anchorRect
          ? anchorRect.top + anchorRect.height / 2
          : targetY;

        transitionRef.current = {
          anchorPhotoId: anchorId,
          anchorViewportY,
          wasNearGalleryTop,
          rects,
        };
      }

      if (nextDensity === "contact") {
        setVisibleCount((count) =>
          Math.max(count, Math.min(photos.length, CONTACT_MIN_BATCH)),
        );
      }
      setUserDensity(nextDensity);
    },
    [dismissPinchHint, photos.length],
  );

  // 2-finger pinch-to-zoom density control inside the gallery wall.
  // Scales only the currently visible plates on rAF (no giant-layer rasterization)
  // and hands off directly into the FLIP glide from each plate's live mid-pinch rect.
  useEffect(() => {
    const archive = archiveRef.current;
    if (!archive || photos.length < 2) return;

    interface PreviewItem {
      frame: HTMLElement;
      cx: number;
      cy: number;
    }

    let previewItems: PreviewItem[] = [];
    let previewRafId: number | null = null;
    let latestRatio = 1;
    let latestMidX = 0;
    let latestMidY = 0;

    const getTouchMetrics = (touches: TouchList) => {
      const t0 = touches[0];
      const t1 = touches[1];
      return {
        dist: Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY),
        midX: (t0.clientX + t1.clientX) / 2,
        midY: (t0.clientY + t1.clientY) / 2,
      };
    };

    const clearPreviewStyles = (items: PreviewItem[]) => {
      for (const { frame } of items) {
        frame.style.transition = "";
        frame.style.transform = "";
        frame.style.transformOrigin = "";
        frame.style.willChange = "";
      }
    };

    const captureVisiblePlates = (): PreviewItem[] => {
      const viewportH = window.innerHeight;
      const frames = archive.querySelectorAll<HTMLElement>(".plate-frame");
      const captured: PreviewItem[] = [];
      frames.forEach((frame) => {
        const rect = frame.getBoundingClientRect();
        if (rect.bottom < -120 || rect.top > viewportH + 120) return;
        frame.style.transition = "none";
        frame.style.transformOrigin = "center center";
        frame.style.willChange = "transform";
        captured.push({
          frame,
          cx: rect.left + rect.width / 2,
          cy: rect.top + rect.height / 2,
        });
      });
      return captured;
    };

    const applyPreviewFrame = () => {
      previewRafId = null;
      const pinch = pinchStateRef.current;
      if (!pinch.active || previewItems.length === 0) return;

      const order = availableDensitiesRef.current;
      const currentIdx = order.indexOf(densityRef.current);
      const canZoomIn = currentIdx > 0;
      const canZoomOut = currentIdx >= 0 && currentIdx < order.length - 1;
      const movingValid =
        (latestRatio > 1 && canZoomIn) || (latestRatio < 1 && canZoomOut);

      const damping = movingValid ? 0.42 : 0.1;
      const minScale = movingValid ? 0.86 : 0.96;
      const maxScale = movingValid ? 1.14 : 1.04;
      const scale = Math.max(
        minScale,
        Math.min(maxScale, 1 + (latestRatio - 1) * damping),
      );

      for (const { frame, cx, cy } of previewItems) {
        const tx = (cx - latestMidX) * (scale - 1);
        const ty = (cy - latestMidY) * (scale - 1);
        frame.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      }
    };

    const springBackPreview = () => {
      if (previewItems.length === 0) return;
      const itemsToReset = previewItems;
      previewItems = [];

      for (const { frame } of itemsToReset) {
        const fromTransform = frame.style.transform;
        frame.style.transition = "";
        frame.style.transform = "";
        frame.style.transformOrigin = "";
        frame.style.willChange = "";
        if (fromTransform && typeof frame.animate === "function") {
          frame.animate(
            [
              { transform: fromTransform, transformOrigin: "center center" },
              {
                transform: "translate3d(0, 0, 0) scale(1)",
                transformOrigin: "center center",
              },
            ],
            {
              duration: 240,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          );
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isLightboxOpenRef.current || e.touches.length !== 2) return;
      dismissPinchHint();
      const { dist, midX, midY } = getTouchMetrics(e.touches);
      const pinch = pinchStateRef.current;

      pinch.active = true;
      pinch.didStep = false;
      pinch.startDist = Math.max(dist, 1);
      latestRatio = 1;
      latestMidX = midX;
      latestMidY = midY;

      if (performance.now() >= pinch.lockedUntil) {
        previewItems = captureVisiblePlates();
      } else {
        previewItems = [];
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const pinch = pinchStateRef.current;
      if (!pinch.active || e.touches.length !== 2 || isLightboxOpenRef.current) {
        return;
      }

      e.preventDefault();
      const { dist, midX, midY } = getTouchMetrics(e.touches);
      const now = performance.now();

      // While a FLIP density transition is gliding into place, keep finger motion
      // from fighting the animation and re-baseline startDist seamlessly.
      if (now < pinch.lockedUntil) {
        pinch.startDist = Math.max(dist, 1);
        return;
      }

      // If fingers stayed down after a previous FLIP settled, start a fresh step cleanly.
      if (previewItems.length === 0) {
        pinch.startDist = Math.max(dist, 1);
        pinch.didStep = false;
        previewItems = captureVisiblePlates();
      }

      const ratio = dist / pinch.startDist;
      latestRatio = ratio;
      latestMidX = midX;
      latestMidY = midY;

      const order = availableDensitiesRef.current;
      const currentIdx = order.indexOf(densityRef.current);
      const canZoomIn = currentIdx > 0;
      const canZoomOut = currentIdx >= 0 && currentIdx < order.length - 1;

      if ((ratio <= 0.82 && canZoomOut) || (ratio >= 1.2 && canZoomIn)) {
        // Flush the latest preview transform synchronously so applyDensity snapshots
        // each plate at its exact mid-pinch visual rect (zero backwards jump).
        if (previewRafId !== null) {
          window.cancelAnimationFrame(previewRafId);
          previewRafId = null;
        }
        applyPreviewFrame();

        const nextDensity =
          ratio <= 0.82 ? order[currentIdx + 1] : order[currentIdx - 1];

        pinch.didStep = true;
        pinch.lockedUntil = now + 440;
        pinch.startDist = Math.max(dist, 1);
        previewItems = [];

        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate(10);
        }
        applyDensity(nextDensity, { x: midX, y: midY });
        return;
      }

      if (previewRafId === null) {
        previewRafId = window.requestAnimationFrame(applyPreviewFrame);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const pinch = pinchStateRef.current;
      if (!pinch.active || e.touches.length >= 2) return;

      if (previewRafId !== null) {
        window.cancelAnimationFrame(previewRafId);
        previewRafId = null;
      }

      pinch.active = false;
      pinch.lastEndedAt = performance.now();

      // Only spring back if the user released without crossing a density threshold;
      // if a step triggered, leave the ongoing FLIP animation completely undisturbed.
      if (!pinch.didStep) {
        springBackPreview();
      } else {
        previewItems = [];
      }
    };

    // Guard iOS Safari proprietary gesture events while pinching inside the gallery.
    const onGestureStart = (e: Event) => {
      if (!isLightboxOpenRef.current) {
        e.preventDefault();
      }
    };

    archive.addEventListener("touchstart", onTouchStart, { passive: true });
    archive.addEventListener("touchmove", onTouchMove, { passive: false });
    archive.addEventListener("touchend", onTouchEnd, { passive: true });
    archive.addEventListener("touchcancel", onTouchEnd, { passive: true });
    archive.addEventListener("gesturestart", onGestureStart, { passive: false });

    return () => {
      if (previewRafId !== null) window.cancelAnimationFrame(previewRafId);
      clearPreviewStyles(previewItems);
      archive.removeEventListener("touchstart", onTouchStart);
      archive.removeEventListener("touchmove", onTouchMove);
      archive.removeEventListener("touchend", onTouchEnd);
      archive.removeEventListener("touchcancel", onTouchEnd);
      archive.removeEventListener("gesturestart", onGestureStart);
    };
  }, [applyDensity, dismissPinchHint, photos.length]);

  // Keyboard shortcuts for density control when Lightbox is closed ([ / ] and 1 / 2 / 3).
  useEffect(() => {
    if (isLightboxOpen || photos.length < 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const order = availableDensitiesRef.current;
      const currentIdx = order.indexOf(densityRef.current);
      if (e.key === "[" || e.key === "-") {
        if (currentIdx >= 0 && currentIdx < order.length - 1) {
          applyDensity(order[currentIdx + 1]);
        }
      } else if (e.key === "]" || e.key === "=" || e.key === "+") {
        if (currentIdx > 0) {
          applyDensity(order[currentIdx - 1]);
        }
      } else if (e.key === "1" || e.key === "2" || e.key === "3") {
        const targetMode = order[Number(e.key) - 1];
        if (targetMode) {
          applyDensity(targetMode);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [applyDensity, isLightboxOpen, photos.length]);

  // Seamlessly append more plates ahead of scroll so unvisited rows don't burn bandwidth.
  useEffect(() => {
    if (visibleCount >= photos.length) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((count) => Math.min(photos.length, count + BATCH_SIZE));
        }
      },
      { rootMargin: "900px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [photos.length, visibleCount]);

  const allBands = useMemo(
    () => buildBands(photos, layout, density),
    [photos, layout, density],
  );
  const bands = useMemo(() => {
    const visible: Band[] = [];
    let count = 0;
    for (const band of allBands) {
      visible.push(band);
      count += band.plates.length;
      if (count >= visibleCount) break;
    }
    return visible;
  }, [allBands, visibleCount]);
  const hasMore = visibleCount < photos.length;

  // Synchronously anchor scroll to the focal photo and run a GPU FLIP glide on density switches.
  useIsomorphicLayoutEffect(() => {
    const snap = transitionRef.current;
    transitionRef.current = null;
    const archive = archiveRef.current;
    if (!snap || !archive) return;

    const viewportH = window.innerHeight;

    // 1) Anchor scroll position so the focal photo stays right under the user's eye/fingers.
    if (!snap.wasNearGalleryTop && snap.anchorPhotoId) {
      const safeId =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(snap.anchorPhotoId)
          : snap.anchorPhotoId.replace(/"/g, '\\"');
      const anchorNode = archive.querySelector<HTMLElement>(
        `[data-photo-id="${safeId}"]`,
      );
      if (anchorNode) {
        const anchorFrame =
          anchorNode.querySelector<HTMLElement>(".plate-frame") ?? anchorNode;
        const newRect = anchorFrame.getBoundingClientRect();
        const newCenterY = newRect.top + newRect.height / 2;
        const deltaY = newCenterY - snap.anchorViewportY;
        if (Math.abs(deltaY) > 1) {
          window.scrollBy({
            top: deltaY,
            behavior: "instant" as ScrollBehavior,
          });
        }
      }
    }

    // 2) Reveal every band currently in or above the viewport immediately (no stagger flash).
    const allBandNodes = archive.querySelectorAll<HTMLElement>(".archive-band");
    allBandNodes.forEach((bandNode) => {
      const rect = bandNode.getBoundingClientRect();
      if (rect.top < viewportH + 160) {
        bandNode.dataset.inView = "true";
      }
    });

    // 3) Compositor-driven WAAPI FLIP glide for currently visible plates.
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) return;

    const plateNodes = archive.querySelectorAll<HTMLElement>("[data-photo-id]");
    const animations: Animation[] = [];

    plateNodes.forEach((node) => {
      const id = node.dataset.photoId;
      if (!id) return;

      const frame = node.querySelector<HTMLElement>(".plate-frame");
      if (!frame || typeof frame.animate !== "function") return;

      const newRect = frame.getBoundingClientRect();
      if (newRect.bottom < -180 || newRect.top > viewportH + 180) return;

      const oldRect = snap.rects.get(id);
      if (oldRect && newRect.width > 0) {
        const dx =
          oldRect.left + oldRect.width / 2 - (newRect.left + newRect.width / 2);
        const dy =
          oldRect.top + oldRect.height / 2 - (newRect.top + newRect.height / 2);
        const scale = Math.max(
          0.35,
          Math.min(2.6, oldRect.width / Math.max(newRect.width, 1)),
        );

        animations.push(
          frame.animate(
            [
              {
                transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scale.toFixed(4)})`,
                transformOrigin: "center center",
              },
              {
                transform: "translate3d(0, 0, 0) scale(1)",
                transformOrigin: "center center",
              },
            ],
            {
              duration: 380,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          ),
        );
      } else {
        animations.push(
          frame.animate(
            [
              {
                opacity: 0,
                transform: "scale(0.96)",
                transformOrigin: "center center",
              },
              {
                opacity: 1,
                transform: "scale(1)",
                transformOrigin: "center center",
              },
            ],
            {
              duration: 280,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
            },
          ),
        );
      }
    });

    return () => {
      for (const anim of animations) {
        anim.cancel();
      }
    };
  }, [density]);

  const markLoaded = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) {
      img.dataset.loaded = "true";
      const frame = img.closest<HTMLElement>(".plate-frame");
      if (frame) frame.dataset.loaded = "true";
    }
  }, []);

  // Unfold gallery bands out of subtle 3D depth on desktop; keep mobile scroll 100% compositor-pure.
  useEffect(() => {
    const archive = archiveRef.current;
    if (!archive) return;

    const bandNodes = Array.from(
      archive.querySelectorAll<HTMLElement>(".archive-band:not([data-in-view])"),
    );
    if (bandNodes.length === 0) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const isMobileViewport = window.matchMedia("(max-width: 767px)").matches;
    if (
      prefersReduced ||
      isMobileViewport ||
      density === "contact" ||
      userDensity !== null ||
      typeof IntersectionObserver === "undefined"
    ) {
      bandNodes.forEach((node) => {
        node.dataset.inView = "true";
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).dataset.inView = "true";
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -3% 0px" },
    );

    bandNodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [bands.length, layout, density, userDensity]);

  const slides = useMemo(
    () =>
      photos.map((photo) => ({
        src: photo.url,
        alt: photo.alt,
        width: photo.width,
        height: photo.height,
      })),
    [photos],
  );

  const activePhoto =
    lightboxIndex >= 0 && lightboxIndex < photos.length
      ? photos[lightboxIndex]
      : null;

  const activePublicId = activePhoto?.publicId;
  const inlineExif = useMemo<ExifData | null>(() => {
    if (
      activePhoto &&
      (activePhoto.camera || activePhoto.exposure || activePhoto.captured)
    ) {
      return {
        camera: activePhoto.camera,
        exposure: activePhoto.exposure,
        captured: activePhoto.captured,
      };
    }
    return null;
  }, [activePhoto]);

  const cachedExif = activePublicId ? exifCache[activePublicId] : undefined;
  const resolvedExif = inlineExif ?? cachedExif ?? null;
  const exifPending = Boolean(
    showExif && activePublicId && !inlineExif && !(activePublicId in exifCache),
  );

  // Fetch EXIF metadata on demand only when the user opens the Lightbox info drawer.
  useEffect(() => {
    if (!isLightboxOpen || !showExif || !activePublicId || inlineExif) return;
    if (activePublicId in exifCache) return;

    const controller = new AbortController();
    fetch(`/api/exif?publicId=${encodeURIComponent(activePublicId)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { exif: null }))
      .then((data: { exif?: ExifData | null }) => {
        setExifCache((prev) => ({ ...prev, [activePublicId]: data.exif ?? null }));
      })
      .catch((err) => {
        if ((err as Error).name !== "AbortError") {
          setExifCache((prev) => ({ ...prev, [activePublicId]: null }));
        }
      });

    return () => controller.abort();
  }, [activePublicId, exifCache, inlineExif, isLightboxOpen, showExif]);

  // Allow pressing "I" to toggle EXIF info while the Lightbox is open.
  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === "i" || e.key === "I") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        setShowExif((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLightboxOpen]);

  const contactCols = contactColumnsFor(layout);

  return (
    <section
      ref={archiveRef}
      className="archive"
      id="gallery"
      data-density={density}
      aria-label="Photograph gallery"
    >
      <div className="archive-grid">
        {bands.map((band, bandIndex) => {
          const totalFr =
            band.plates.reduce((sum, plate) => sum + plate.fr, 0) + band.filler;
          const colCount = band.plates.length + (band.filler > 0 ? 1 : 0);
          const totalOverhead = `(var(--cell-x) * 2 * ${colCount} + ${colCount - 1}px)`;
          const trackFor = (fr: number, colIndex: number) => {
            const cellOverhead = `(var(--cell-x) * 2 + ${colIndex === 0 ? 0 : 1}px)`;
            return `calc((100% - ${totalOverhead}) * ${(fr / totalFr).toFixed(6)} + ${cellOverhead})`;
          };

          const columns =
            density === "exhibition"
              ? "minmax(0, 1fr)"
              : density === "contact"
                ? `repeat(${contactCols}, minmax(0, 1fr))`
                : [
                    ...band.plates.map((plate, i) => trackFor(plate.fr, i)),
                    ...(band.filler
                      ? [trackFor(band.filler, band.plates.length)]
                      : []),
                  ].join(" ");

          return (
            <div
              className="archive-band"
              key={`${density}-${bandIndex}`}
              data-in-view={
                bandIndex === 0 ||
                density === "contact" ||
                userDensity !== null
                  ? "true"
                  : undefined
              }
              style={{ "--band-columns": columns } as CSSProperties}
            >
              {band.plates.map(({ photo, index, fr }, plateIdx) => {
                const sizes =
                  density === "contact"
                    ? `${Math.ceil(100 / contactCols)}vw`
                    : density === "exhibition"
                      ? layout === "mobile"
                        ? "100vw"
                        : "min(92vw, 1080px)"
                      : `${Math.ceil((fr / totalFr) * 100)}vw`;

                const eagerCutoff = density === "contact" ? 18 : 3;

                return (
                  <button
                    type="button"
                    className="archive-item"
                    key={photo.id}
                    data-photo-id={photo.id}
                    style={
                      {
                        "--plate-order": plateIdx,
                        "--plate-ar": fr.toFixed(4),
                      } as CSSProperties
                    }
                    onClick={() => {
                      if (
                        performance.now() - pinchStateRef.current.lastEndedAt <
                        260
                      ) {
                        return;
                      }
                      setLightboxIndex(index);
                    }}
                    aria-label={`Open photograph ${index + 1} of ${photos.length} in viewer`}
                  >
                    <span
                      className="plate-frame"
                      style={{
                        aspectRatio:
                          density === "contact"
                            ? "1 / 1"
                            : photo.width && photo.height
                              ? `${photo.width} / ${photo.height}`
                              : undefined,
                      }}
                    >
                      {photo.auraUrl && (
                        <img
                          className="plate-lqip"
                          src={photo.auraUrl}
                          alt=""
                          aria-hidden="true"
                          loading={index < eagerCutoff ? "eager" : "lazy"}
                          decoding="async"
                        />
                      )}
                      <img
                        ref={markLoaded}
                        className="plate-img"
                        src={photo.thumbUrl ?? photo.url}
                        srcSet={photo.thumbSrcSet}
                        sizes={sizes}
                        alt={photo.alt || "Photograph"}
                        width={photo.width}
                        height={photo.height}
                        loading={index < eagerCutoff ? "eager" : "lazy"}
                        fetchPriority={index === 0 ? "high" : undefined}
                        decoding="async"
                        onLoad={(event) => {
                          event.currentTarget.dataset.loaded = "true";
                          const frame =
                            event.currentTarget.closest<HTMLElement>(
                              ".plate-frame",
                            );
                          if (frame) frame.dataset.loaded = "true";
                        }}
                      />
                    </span>
                  </button>
                );
              })}
              {density === "contact"
                ? Array.from({ length: band.filler }).map((_, fillerIdx) => (
                    <span
                      key={`filler-${fillerIdx}`}
                      className="archive-filler"
                      aria-hidden="true"
                    />
                  ))
                : band.filler > 0 && (
                    <span className="archive-filler" aria-hidden="true" />
                  )}
            </div>
          );
        })}

        {hasMore && (
          <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />
        )}
      </div>

      {photos.length >= 2 && (
        <>
          {layout === "mobile" && (
            <div
              className="pinch-hint"
              aria-hidden="true"
              data-visible={
                pinchHintVisible && dockVisible && !isLightboxOpen
                  ? "true"
                  : undefined
              }
            >
              <svg
                className="pinch-hint-icon"
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="square"
              >
                <path d="M4.5 1.5H1.5V4.5" />
                <path d="M1.5 1.5L4.75 4.75" />
                <path d="M7.5 10.5H10.5V7.5" />
                <path d="M10.5 10.5L7.25 7.25" />
              </svg>
              <span>Pinch grid</span>
            </div>
          )}

          <div
            className="density-dock"
            role="group"
            aria-label="Gallery density"
            data-visible={dockVisible && !isLightboxOpen ? "true" : undefined}
          >
            {availableDensities.map((mode, idx) => {
              const active = density === mode;
              const meta = DENSITY_META[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  className="density-dock-btn"
                  aria-label={meta.label}
                  aria-pressed={active}
                  data-active={active || undefined}
                  title={`${meta.hint} (${idx + 1})`}
                  onClick={() => applyDensity(mode)}
                >
                  <DensityIcon mode={mode} />
                </button>
              );
            })}
          </div>
        </>
      )}

      <Lightbox
        open={isLightboxOpen}
        close={() => {
          setShowExif(false);
          setLightboxIndex(-1);
        }}
        index={Math.max(0, lightboxIndex)}
        slides={slides}
        carousel={{ preload: 1 }}
        plugins={[Zoom]}
        zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
        animation={{ fade: 300, swipe: 300 }}
        toolbar={{
          buttons: [
            activePublicId ? (
              <button
                key="exif-toggle"
                type="button"
                className="yarl__button lightbox-info-btn"
                aria-label={
                  showExif ? "Hide camera metadata" : "Show camera metadata"
                }
                aria-pressed={showExif}
                data-active={showExif || undefined}
                title="Camera info (I)"
                onClick={() => setShowExif((prev) => !prev)}
              >
                <Info {...ICON} />
              </button>
            ) : null,
            "close",
          ],
        }}
        on={{
          view: ({ index }) => {
            if (lightboxIndex >= 0 && index !== lightboxIndex) {
              setLightboxIndex(index);
            }
          },
        }}
        render={{
          iconClose: () => <X {...ICON} />,
          iconPrev: () => <ChevronLeft {...ICON} />,
          iconNext: () => <ChevronRight {...ICON} />,
          iconZoomIn: () => <ZoomIn {...ICON} />,
          iconZoomOut: () => <ZoomOut {...ICON} />,
          controls: () => (
            <>
              {activePhoto?.auraUrl && (
                <div className="lightbox-aura" aria-hidden="true">
                  <img src={activePhoto.auraUrl} alt="" decoding="async" />
                </div>
              )}
              {lightboxIndex >= 0 && photos.length > 0 && (
                <div className="lightbox-counter" aria-live="polite">
                  {padCounter(lightboxIndex + 1, photos.length)} /{" "}
                  {padCounter(photos.length, photos.length)}
                </div>
              )}
              {showExif && activePhoto && (
                <div
                  className="lightbox-exif"
                  role="region"
                  aria-label="Camera metadata"
                >
                  {exifPending ? (
                    <span className="lightbox-exif-spec" aria-hidden="true">
                      ···
                    </span>
                  ) : resolvedExif ? (
                    <>
                      {resolvedExif.camera && (
                        <span className="lightbox-exif-camera">
                          {resolvedExif.camera}
                        </span>
                      )}
                      {resolvedExif.exposure && (
                        <span className="lightbox-exif-spec">
                          {resolvedExif.exposure}
                        </span>
                      )}
                      {resolvedExif.captured && (
                        <span className="lightbox-exif-date">
                          {resolvedExif.captured}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="lightbox-exif-spec">
                      No camera metadata
                    </span>
                  )}
                </div>
              )}
            </>
          ),
        }}
      />
    </section>
  );
}
