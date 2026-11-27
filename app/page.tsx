import { v2 as cloudinary } from "cloudinary";
import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { Footer } from "./components/footer";
import { Gallery, type Photo } from "./components/gallery";
import { IntroShell, type IntroPhoto } from "./components/intro";

export const metadata: Metadata = {
  title: "Thamaraimanalan M — Photography",
  description: "Photography by Thamaraimanalan M.",
};

type CloudinaryPhotoResource = {
  public_id: string;
  secure_url: string;
  width: number;
  height: number;
  tags?: string[];
  image_metadata?: Record<string, string | number | undefined>;
};

const PRIORITY_TAGS = ["show", "fav", "ultimate"];

/** Parses EXIF values such as "28/10", "2.8", or "35.0 mm" into a number. */
function parseExifNumber(value: string | number | undefined): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  const fraction = value.match(/^\s*(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator ? Number(fraction[1]) / denominator : undefined;
  }
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function trimNumber(value: number, digits = 1): string {
  return Number(value.toFixed(digits)).toString();
}

function formatShutter(value: string | number | undefined): string | undefined {
  if (typeof value === "string" && /^\s*1\s*\/\s*\d+/.test(value)) {
    return `${value.replace(/\s+/g, "")}S`;
  }
  const seconds = parseExifNumber(value);
  if (!seconds || seconds <= 0) return undefined;
  if (seconds < 1) return `1/${Math.round(1 / seconds)}S`;
  return `${trimNumber(seconds)}S`;
}

/** Builds clean camera / exposure / date strings from Cloudinary EXIF. */
function formatExif(meta: CloudinaryPhotoResource["image_metadata"]) {
  if (!meta) return {};

  const make = String(meta.Make ?? "").trim();
  const model = String(meta.Model ?? "").trim();
  const makeWord = make.split(/\s+/)[0]?.toLowerCase() ?? "";
  const camera =
    model && makeWord && !model.toLowerCase().includes(makeWord)
      ? `${make} ${model}`
      : model || make || undefined;

  const focal = parseExifNumber(meta.FocalLength);
  const aperture = parseExifNumber(meta.FNumber ?? meta.ApertureValue);
  const shutter = formatShutter(meta.ExposureTime);
  const iso = parseExifNumber(
    meta.ISO ?? meta.ISOSpeedRatings ?? meta.PhotographicSensitivity,
  );

  const exposure = [
    focal ? `${Math.round(focal)}MM` : undefined,
    aperture ? `F/${trimNumber(aperture)}` : undefined,
    shutter,
    iso ? `ISO ${Math.round(iso)}` : undefined,
  ].filter(Boolean);

  const dateMatch = String(meta.DateTimeOriginal ?? meta.CreateDate ?? "").match(
    /^(\d{4})[:\-](\d{2})[:\-](\d{2})/,
  );

  return {
    camera: camera ? camera.toUpperCase() : undefined,
    exposure: exposure.length ? exposure.join(" · ") : undefined,
    captured: dateMatch ? `${dateMatch[1]}.${dateMatch[2]}.${dateMatch[3]}` : undefined,
  };
}

const CLOUDINARY_UPLOAD_SEGMENT = "/image/upload/";

function buildCloudinaryUrl(url: string, transforms: string): string {
  const idx = url.indexOf(CLOUDINARY_UPLOAD_SEGMENT);
  if (idx === -1) return url;
  const prefix = url.slice(0, idx + CLOUDINARY_UPLOAD_SEGMENT.length);
  const suffix = url.slice(idx + CLOUDINARY_UPLOAD_SEGMENT.length);
  return `${prefix}${transforms}/${suffix}`;
}

async function getPhotos(): Promise<Photo[]> {
  "use cache";
  cacheLife("hours");

  const cloudName =
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (cloudName && apiKey && apiSecret) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
  }

  if (!cloudinary.config().cloud_name) return [];

  try {
    const photos: CloudinaryPhotoResource[] = [];
    let nextCursor: string | undefined;

    do {
      const results = (await cloudinary.search
        .expression("folder:portfolio")
        .with_field("tags")
        .with_field("image_metadata")
        .sort_by("created_at", "desc")
        .max_results(100)
        .next_cursor(nextCursor)
        .execute()) as {
        resources: CloudinaryPhotoResource[];
        next_cursor?: string;
      };

      photos.push(...results.resources);
      nextCursor = results.next_cursor;
    } while (nextCursor);

    // Prioritize photos tagged with "show", "fav", or "ultimate"
    const prioritized = photos.filter(
      (photo) =>
        photo.tags?.includes("show") ||
        photo.tags?.includes("fav") ||
        photo.tags?.includes("ultimate"),
    );
    const remaining = photos.filter(
      (photo) =>
        !photo.tags?.includes("show") &&
        !photo.tags?.includes("fav") &&
        !photo.tags?.includes("ultimate"),
    );

    const orderedPhotos = [...prioritized, ...remaining];

    return orderedPhotos.map((photo) => {
      const thumb480 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:eco,w_480,c_limit",
      );
      const thumb720 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:eco,w_720,c_limit",
      );
      const thumb960 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:eco,w_960,c_limit",
      );
      const auraUrl = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:low,w_64,c_limit",
      );
      const lightboxUrl = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_1600,c_limit",
      );

      return {
        id: photo.public_id,
        url: lightboxUrl,
        thumbUrl: thumb720,
        thumbSrcSet: `${thumb480} 480w, ${thumb720} 720w, ${thumb960} 960w`,
        auraUrl,
        publicId: photo.public_id,
        width: photo.width,
        height: photo.height,
        alt: photo.public_id.split("/").pop() || "Photography",
        title:
          (photo.public_id.split("/").pop() || "Untitled")
            .replace(/[_-]+/g, " ")
            .trim() || "Untitled",
        tags: photo.tags || [],
        category: photo.tags?.find((tag) => !PRIORITY_TAGS.includes(tag)),
        ...formatExif(photo.image_metadata),
      };
    });
  } catch (error) {
    console.error("Failed to fetch photography from Cloudinary:", error);
    return [];
  }
}

/** Reuse the first 6 prioritized gallery photos so the browser cache is shared with Row 1–2. */
function pickIntroPhotos(photos: Photo[]): IntroPhoto[] {
  const pool = photos.slice(0, 6);
  const leadIndex = Math.max(
    0,
    pool.findIndex((photo) => photo.tags?.includes("ultimate")),
  );
  const ordered = [pool[leadIndex], ...pool.filter((_, i) => i !== leadIndex)]
    .filter(Boolean);

  return ordered.map((photo) => ({
    id: photo.id,
    src: photo.thumbUrl ?? photo.url,
    srcSet: photo.thumbSrcSet,
    auraSrc: photo.auraUrl,
    width: photo.width,
    height: photo.height,
    alt: photo.alt,
  }));
}

export default async function PhotographyPage() {
  "use cache";
  cacheLife("hours");

  const photos = await getPhotos();

  return (
    <IntroShell photos={pickIntroPhotos(photos)}>
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-inner">
            <h1 id="hero-title" className="hero-title">
              Still <em className="hero-title-em">Frames</em>
            </h1>
            <a
              href="https://thamarai.dev"
              target="_blank"
              rel="noreferrer"
              className="nav-link hero-portfolio"
            >
              Portfolio
              <ArrowUpRight size={13} strokeWidth={1.5} aria-hidden="true" />
            </a>
          </div>
        </section>

        {photos.length > 0 ? (
          <Gallery photos={photos} />
        ) : (
          <section className="state-cell" role="status">
            <p className="state-label">00 // Archive empty</p>
            <p className="state-copy">
              No photographs could be loaded from the archive. Check the
              Cloudinary credentials and the <code>portfolio</code> folder, then
              reload this page.
            </p>
          </section>
        )}
      </main>
      <Footer />
    </IntroShell>
  );
}
