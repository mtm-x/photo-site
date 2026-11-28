"use client";

import { ChevronLeft, ChevronRight, Info, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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

function buildBands(photos: Photo[], layout: Layout): Band[] {
  const bands: Band[] = [];
  let cursor = 0;

  while (cursor < photos.length) {
    const remaining = photos.length - cursor;
    const targetCount =
      layout === "mobile"
        ? 1
        : layout === "tablet"
          ? Math.min(2, remaining)
          : nextDesktopCount(photos, cursor);

    const slice = photos.slice(cursor, cursor + targetCount);
    const plates = slice.map((photo, i) => ({
      photo,
      index: cursor + i,
      fr: aspectRatio(photo),
    }));

    // Keep an orphan 1-up plate on desktop/tablet from stretching full-width.
    const needsFiller = layout !== "mobile" && slice.length === 1 && plates[0].fr < 1.8;
    bands.push({ plates, filler: needsFiller ? 1.25 : 0 });

    cursor += slice.length;
  }

  return bands;
}

const INITIAL_BATCH = 24;
const BATCH_SIZE = 24;

function padCounter(value: number, total: number): string {
  const digits = Math.max(2, String(total).length);
  return String(value).padStart(digits, "0");
}

export function Gallery({
  photos,
  lightboxIndex: controlledIndex,
  onLightboxIndexChange,
}: GalleryProps) {
  const [internalIndex, setInternalIndex] = useState(-1);
  const [showExif, setShowExif] = useState(false);
  const [exifCache, setExifCache] = useState<Record<string, ExifData | null>>({});
  const [layout, setLayout] = useState<Layout>("desktop");
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH);
  const archiveRef = useRef<HTMLElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const lightboxIndex = controlledIndex ?? internalIndex;
  const setLightboxIndex = onLightboxIndexChange ?? setInternalIndex;
  const isLightboxOpen = lightboxIndex >= 0;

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

  const allBands = useMemo(() => buildBands(photos, layout), [photos, layout]);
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

  const markLoaded = (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) {
      img.dataset.loaded = "true";
      const frame = img.closest<HTMLElement>(".plate-frame");
      if (frame) frame.dataset.loaded = "true";
    }
  };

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
  }, [bands.length, layout]);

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

  return (
    <section
      ref={archiveRef}
      className="archive"
      id="gallery"
      aria-label="Photograph gallery"
    >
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
          layout === "mobile"
            ? "minmax(0, 1fr)"
            : [
                ...band.plates.map((plate, i) => trackFor(plate.fr, i)),
                ...(band.filler ? [trackFor(band.filler, band.plates.length)] : []),
              ].join(" ");

        return (
          <div
            className="archive-band"
            key={bandIndex}
            data-in-view={bandIndex === 0 ? "true" : undefined}
            style={{ "--band-columns": columns } as CSSProperties}
          >
            {band.plates.map(({ photo, index, fr }, plateIdx) => {
              const sizes =
                layout === "mobile"
                  ? "100vw"
                  : `${Math.ceil((fr / totalFr) * 100)}vw`;

              return (
                <button
                  type="button"
                  className="archive-item"
                  key={photo.id}
                  style={{ "--plate-order": plateIdx } as CSSProperties}
                  onClick={() => setLightboxIndex(index)}
                  aria-label={`Open photograph ${index + 1} of ${photos.length} in viewer`}
                >
                  <span
                    className="plate-frame"
                    style={{
                      aspectRatio:
                        photo.width && photo.height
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
                        loading={index < 6 ? "eager" : "lazy"}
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
                      loading={index < 3 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : undefined}
                      decoding="async"
                      onLoad={(event) => {
                        event.currentTarget.dataset.loaded = "true";
                        const frame =
                          event.currentTarget.closest<HTMLElement>(".plate-frame");
                        if (frame) frame.dataset.loaded = "true";
                      }}
                    />
                  </span>
                </button>
              );
            })}
            {band.filler > 0 && (
              <span className="archive-filler" aria-hidden="true" />
            )}
          </div>
        );
      })}

      {hasMore && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}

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
