"use client";

import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Lightbox from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";

export interface Photo {
  id: string;
  url: string;
  thumbUrl?: string;
  thumbSrcSet?: string;
  auraUrl?: string;
  publicId?: string;
  width: number;
  height: number;
  alt: string;
  title?: string;
  tags?: string[];
  category?: string;
  camera?: string;
  exposure?: string;
  captured?: string;
}

interface GalleryProps {
  photos: Photo[];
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

export function Gallery({ photos }: GalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [layout, setLayout] = useState<Layout>("desktop");
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH);
  const sentinelRef = useRef<HTMLDivElement>(null);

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
  const indexWidth = Math.max(2, String(photos.length).length);

  const markLoaded = (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) img.dataset.loaded = "true";
  };

  return (
    <section className="archive" id="gallery" aria-label="Photograph index">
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
            style={{ "--band-columns": columns } as CSSProperties}
          >
            {band.plates.map(({ photo, index, fr }) => {
              const number = String(index + 1).padStart(indexWidth, "0");
              const title = photo.title ?? photo.alt;
              const sizes =
                layout === "mobile"
                  ? "100vw"
                  : `${Math.ceil((fr / totalFr) * 100)}vw`;
              const spec = photo.exposure
                ? [photo.camera, photo.exposure].filter(Boolean).join(" — ")
                : photo.camera ?? `${photo.width} × ${photo.height} PX`;

              return (
                <button
                  type="button"
                  className="archive-item"
                  key={photo.id}
                  onClick={() => setLightboxIndex(index)}
                  aria-label={`Open plate ${number}, ${title}, in the viewer`}
                >
                  <span className="plate-frame">
                    <img
                      ref={markLoaded}
                      src={photo.thumbUrl ?? photo.url}
                      srcSet={photo.thumbSrcSet}
                      sizes={sizes}
                      alt={photo.alt || title}
                      width={photo.width}
                      height={photo.height}
                      loading={index < 3 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : undefined}
                      decoding="async"
                      onLoad={(event) => {
                        event.currentTarget.dataset.loaded = "true";
                      }}
                    />
                  </span>
                  <span className="plate-meta">
                    <span className="plate-meta-row">
                      <span className="plate-index">{`${number} //`}</span>
                      <span className="plate-title">{title}</span>
                      {(photo.category || photo.captured) && (
                        <span className="plate-aside">
                          {photo.category ?? photo.captured}
                        </span>
                      )}
                    </span>
                    <span className="plate-exif">{spec}</span>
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
        open={lightboxIndex >= 0}
        close={() => setLightboxIndex(-1)}
        index={lightboxIndex}
        slides={photos.map((photo) => ({
          src: photo.url,
          alt: photo.alt,
          width: photo.width,
          height: photo.height,
        }))}
        carousel={{ preload: 1 }}
        plugins={[Zoom, Counter]}
        counter={{ container: { style: { top: "unset", bottom: 0 } } }}
        zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
        animation={{ fade: 300, swipe: 300 }}
        render={{
          iconClose: () => <X {...ICON} />,
          iconPrev: () => <ChevronLeft {...ICON} />,
          iconNext: () => <ChevronRight {...ICON} />,
          iconZoomIn: () => <ZoomIn {...ICON} />,
          iconZoomOut: () => <ZoomOut {...ICON} />,
        }}
      />
    </section>
  );
}
