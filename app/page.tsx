import { v2 as cloudinary } from "cloudinary";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import type { Photo } from "./components/gallery";
import { PhotographyShowcase, type IntroPhoto } from "./components/intro";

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
        heroThumbUrl: thumb480,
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

/**
 * Pick 15 prioritized portrait-leaning Cloudinary photos (using w_480 transforms
 * shared with the browser cache via thumbSrcSet): 6 featured fanned plates +
 * 9 monolith 3×3 grid plates.
 */
function pickHeroPhotos(photos: Photo[]): IntroPhoto[] {
  if (photos.length === 0) return [];

  const indexed = photos.map((photo, galleryIndex) => ({ photo, galleryIndex }));
  const isPriority = (photo: Photo) =>
    Boolean(
      photo.tags?.some((tag) => PRIORITY_TAGS.includes(tag)),
    );
  const isUltimate = (photo: Photo) => Boolean(photo.tags?.includes("ultimate"));
  const isPortraitish = (photo: Photo) =>
    photo.width > 0 && photo.height > 0 ? photo.height >= photo.width * 0.92 : true;

  const ranked = [
    ...indexed.filter(({ photo }) => isUltimate(photo) && isPortraitish(photo)),
    ...indexed.filter(
      ({ photo }) => isPriority(photo) && !isUltimate(photo) && isPortraitish(photo),
    ),
    ...indexed.filter(({ photo }) => isUltimate(photo) && !isPortraitish(photo)),
    ...indexed.filter(
      ({ photo }) => isPriority(photo) && !isUltimate(photo) && !isPortraitish(photo),
    ),
    ...indexed.filter(({ photo }) => !isPriority(photo) && isPortraitish(photo)),
    ...indexed.filter(({ photo }) => !isPriority(photo) && !isPortraitish(photo)),
  ];

  const unique: typeof indexed = [];
  const seen = new Set<string>();
  for (const entry of ranked) {
    if (seen.has(entry.photo.id)) continue;
    seen.add(entry.photo.id);
    unique.push(entry);
  }

  // Spread evenly across top prioritized candidates so consecutive burst shots
  // don't cluster side-by-side in the fanned cards or 3×3 grid.
  const picked: typeof indexed = [];
  if (unique.length >= 15) {
    const pool = unique.slice(0, Math.min(unique.length, 30));
    const step = pool.length / 15;
    const used = new Set<number>();
    for (let i = 0; i < 15; i++) {
      const idx = Math.min(pool.length - 1, Math.floor(i * step));
      used.add(idx);
      picked.push(pool[idx]);
    }
    for (let i = 0; picked.length < 15 && i < pool.length; i++) {
      if (!used.has(i)) picked.push(pool[i]);
    }
  } else {
    for (let i = 0; i < 15; i++) {
      picked.push(unique[i % unique.length]);
    }
  }

  return picked.map(({ photo, galleryIndex }) => ({
    id: photo.id,
    galleryIndex,
    src: photo.heroThumbUrl ?? photo.thumbUrl ?? photo.url,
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
  const heroPhotos = pickHeroPhotos(photos);
  const copyrightYear = new Date().getFullYear();

  return (
    <PhotographyShowcase
      photos={photos}
      heroPhotos={heroPhotos}
      copyrightYear={copyrightYear}
    />
  );
}
