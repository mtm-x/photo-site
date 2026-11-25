"use client";

import { Maximize2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
  publicId?: string;
  width: number;
  height: number;
  alt: string;
  tags?: string[];
}

interface GalleryProps {
  photos: Photo[];
}

export function Gallery({ photos }: GalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [columnCount, setColumnCount] = useState<1 | 2 | 3>(3);

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 640px)");
    const tabletQuery = window.matchMedia("(max-width: 1100px)");

    const updateColumns = () => {
      if (mobileQuery.matches) {
        setColumnCount(1);
      } else if (tabletQuery.matches) {
        setColumnCount(2);
      } else {
        setColumnCount(3);
      }
    };

    updateColumns();
    mobileQuery.addEventListener("change", updateColumns);
    tabletQuery.addEventListener("change", updateColumns);
    return () => {
      mobileQuery.removeEventListener("change", updateColumns);
      tabletQuery.removeEventListener("change", updateColumns);
    };
  }, []);

  const photoIndexById = useMemo(() => {
    const map = new Map<string, number>();
    photos.forEach((photo, index) => map.set(photo.id, index));
    return map;
  }, [photos]);

  const columns = useMemo(() => {
    const result: Photo[][] = Array.from({ length: columnCount }, () => []);
    photos.forEach((photo, index) => result[index % columnCount].push(photo));
    return result;
  }, [photos, columnCount]);

  const openPhoto = (photo: Photo) => {
    const index = photoIndexById.get(photo.id) ?? 0;
    setLightboxIndex(index);
  };

  const renderThumbnail = (photo: Photo, index: number, sizes: string) => (
    <img
      src={photo.thumbUrl ?? photo.url}
      srcSet={photo.thumbSrcSet}
      sizes={sizes}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      loading={index < 3 ? "eager" : "lazy"}
      decoding="async"
    />
  );

  return (
    <div className="gallery-page font-serif">
      <main>
        <section className="page-intro">
          <div className="page-intro-name">
            <h1>Photographs<br /><em>by thamaraimanalan.</em></h1>
          </div>
        </section>

        <section className="archive-section" id="gallery">
          {columnCount === 1 ? (
            <div className="archive-mobile">
              {photos.map((photo, index) => (
                <button
                  type="button"
                  className="archive-item"
                  key={photo.id}
                  onClick={() => openPhoto(photo)}
                  aria-label={`Open ${photo.alt} in the viewer`}
                >
                  {renderThumbnail(photo, index, "100vw")}
                </button>
              ))}
            </div>
          ) : (
            <div
              className={`archive-columns ${
                columnCount === 2 ? "archive-columns-two" : "archive-columns-three"
              }`}
            >
              {columns.map((column, columnIndex) => (
                <div className="archive-column" key={columnIndex}>
                  {column.map((photo) => {
                    const originalIndex = photoIndexById.get(photo.id) ?? 0;
                    const sizes =
                      columnCount === 2 ? "(max-width: 1100px) 50vw, 50vw" : "33vw";
                    return (
                      <button
                        type="button"
                        className="archive-item"
                        key={photo.id}
                        onClick={() => openPhoto(photo)}
                        aria-label={`Open ${photo.alt} in the viewer`}
                      >
                        {renderThumbnail(photo, originalIndex, sizes)}
                        <span className="archive-item-info">
                          <span>{String(originalIndex + 1).padStart(3, "0")}</span>
                          <Maximize2 size={13} strokeWidth={1.5} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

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
        plugins={[Zoom, Counter]}
        counter={{ container: { style: { top: "unset", bottom: 0 } } }}
        zoom={{ maxZoomPixelRatio: 3, scrollToZoom: true }}
        animation={{ fade: 300, swipe: 300 }}
      />
    </div>
  );
}
