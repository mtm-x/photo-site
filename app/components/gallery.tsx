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
  const archiveColumns = useMemo(() => {
    const columns: Photo[][] = [[], [], []];
    photos.forEach((photo, index) => columns[index % 3].push(photo));
    return columns;
  }, [photos]);
  const archiveColumnsTwo = useMemo(() => {
    const columns: Photo[][] = [[], []];
    photos.forEach((photo, index) => columns[index % 2].push(photo));
    return columns;
  }, [photos]);

  const openPhoto = (photo: Photo) => {
    const index = photos.findIndex((item) => item.id === photo.id);
    setLightboxIndex(Math.max(index, 0));
  };

  return (
    <div className="gallery-page font-serif">
      <main>
        <section className="page-intro">
          <div className="page-intro-name">
            <h1>Photographs<br /><em>by thamaraimanalan.</em></h1>
          </div>
        </section>

        <section className="archive-section" id="gallery">
          <div className="archive-mobile">
            {photos.map((photo, index) => (
              <button
                type="button"
                className="archive-item"
                key={photo.id}
                onClick={() => openPhoto(photo)}
                aria-label={`Open ${photo.alt} in the viewer`}
              >
                <img src={photo.url} alt={photo.alt} loading={index < 6 ? "eager" : "lazy"} />
              </button>
            ))}
          </div>
          <div className="archive-columns archive-columns-two">
            {archiveColumnsTwo.map((column, columnIndex) => (
              <div className="archive-column" key={columnIndex}>
                {column.map((photo) => {
                  const originalIndex = photos.findIndex((item) => item.id === photo.id);
                  return (
                    <button type="button" className="archive-item" key={photo.id} onClick={() => openPhoto(photo)} aria-label={`Open ${photo.alt} in the viewer`}>
                      <img src={photo.url} alt={photo.alt} loading={originalIndex < 6 ? "eager" : "lazy"} />
                      <span className="archive-item-info"><span>{String(originalIndex + 1).padStart(3, "0")}</span><Maximize2 size={13} strokeWidth={1.5} /></span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="archive-columns archive-columns-three">
            {archiveColumns.map((column, columnIndex) => (
              <div className="archive-column" key={columnIndex}>
                {column.map((photo) => {
                  const originalIndex = photos.findIndex((item) => item.id === photo.id);
                  return (
                    <button type="button" className="archive-item" key={photo.id} onClick={() => openPhoto(photo)} aria-label={`Open ${photo.alt} in the viewer`}>
                      <img src={photo.url} alt={photo.alt} loading={originalIndex < 6 ? "eager" : "lazy"} />
                      <span className="archive-item-info"><span>{String(originalIndex + 1).padStart(3, "0")}</span><Maximize2 size={13} strokeWidth={1.5} /></span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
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
