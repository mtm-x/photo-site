import { v2 as cloudinary } from "cloudinary";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import type { Photo } from "./components/gallery";
import { PhotographyShowcase, type IntroPhoto } from "./components/intro";
import { formatExif } from "./lib/exif";

export const metadata: Metadata = {
  title: "Thamaraimanalan M — Photography",
  description: "Photography by Thamaraimanalan M.",
};

type CloudinaryPhotoResource = {
  public_id: string;
  secure_url: string;
  width: number;
  height: number;
  created_at?: string;
  tags?: string[];
  image_metadata?: Record<string, string | number | undefined>;
};

const PRIORITY_TAGS = ["show", "fav", "ultimate"];

/**
 * Extracts a YYYY-MM-DD day key from EXIF capture date, camera filename
 * (e.g. IMG_20261024_...), or Cloudinary created_at so hero mosaic tiles
 * never show two photos from the same day simultaneously.
 */
function extractPhotoDayKey(
  photo: Pick<Photo, "publicId" | "id" | "captured">,
  createdAt?: string,
): string {
  if (photo.captured) {
    return photo.captured.replace(/\./g, "-");
  }
  const source = photo.publicId ?? photo.id;
  const filenameDate = source.match(
    /(?:^|[_/-])((?:19|20)\d{2})[-_]?([01]\d)[-_]?([0-3]\d)(?:[_-]|$)/,
  );
  if (filenameDate) {
    const month = Number(filenameDate[2]);
    const day = Number(filenameDate[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${filenameDate[1]}-${filenameDate[2]}-${filenameDate[3]}`;
    }
  }
  if (createdAt && /^\d{4}-\d{2}-\d{2}/.test(createdAt)) {
    return createdAt.slice(0, 10);
  }
  return photo.id;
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
        "f_auto,q_auto:low,w_64,e_blur:800,e_saturation:25,c_limit",
      );
      const lightboxUrl = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_1600,c_limit",
      );

      const exif = formatExif(photo.image_metadata);
      const dayKey = extractPhotoDayKey(
        { id: photo.public_id, publicId: photo.public_id, captured: exif.captured },
        photo.created_at,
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
        dayKey,
        ...exif,
      };
    });
  } catch (error) {
    console.error("Failed to fetch photography from Cloudinary:", error);
    return [];
  }
}

/**
 * Pick prioritized portrait-leaning Cloudinary photos (using w_480 transforms
 * shared with browser cache via thumbSrcSet) with strict different-day diversity:
 * - 0..5: 6 featured diagonal fanned plates (desktop), distinct days first
 * - 6..14: initial 9 monolith 3×3 grid plates — strictly 9 distinct days
 * - 15..: reserve pool of additional distinct days for the living 3D mosaic flip
 */
function pickHeroPhotos(photos: Photo[]): IntroPhoto[] {
  if (photos.length === 0) return [];

  const indexed = photos.map((photo, galleryIndex) => ({
    photo,
    galleryIndex,
    dayKey: photo.dayKey ?? extractPhotoDayKey(photo),
  }));
  const isPriority = (photo: Photo) =>
    Boolean(photo.tags?.some((tag) => PRIORITY_TAGS.includes(tag)));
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

  // Deduplicate by photo ID while preserving priority ranking.
  const unique: typeof indexed = [];
  const seenIds = new Set<string>();
  for (const entry of ranked) {
    if (seenIds.has(entry.photo.id)) continue;
    seenIds.add(entry.photo.id);
    unique.push(entry);
  }

  // Keep the strongest photo for each unique capture day first.
  const onePerDay: typeof indexed = [];
  const seenDays = new Set<string>();
  for (const entry of unique) {
    if (seenDays.has(entry.dayKey)) continue;
    seenDays.add(entry.dayKey);
    onePerDay.push(entry);
  }

  const usedIds = new Set<string>();
  const takeUnique = (
    count: number,
    preferDistinctDays: boolean,
    blockedDays?: Set<string>,
  ) => {
    const out: typeof indexed = [];
    const localDays = new Set<string>(blockedDays ?? []);

    const tryPool = (pool: typeof indexed, enforceDay: boolean) => {
      for (const entry of pool) {
        if (out.length >= count) break;
        if (usedIds.has(entry.photo.id)) continue;
        if (enforceDay && localDays.has(entry.dayKey)) continue;
        usedIds.add(entry.photo.id);
        localDays.add(entry.dayKey);
        out.push(entry);
      }
    };

    if (preferDistinctDays) {
      tryPool(onePerDay, true);
    }
    tryPool(unique, true);
    if (out.length < count) {
      tryPool(unique, false);
    }
    while (out.length < count && unique.length > 0) {
      out.push(unique[out.length % unique.length]);
    }
    return out;
  };

  // 1) Initial 9 monolith tiles: strictly 9 different days.
  const gridEntries = takeUnique(9, true);
  const gridDays = new Set(gridEntries.map((e) => e.dayKey));

  // 2) 6 featured fanned plates (preferring days distinct from each other & grid when available).
  const fannedEntries = takeUnique(6, true, gridDays);

  // 3) Reserve pool for living 3D mosaic flips: distinct days first (up to 36 more).
  const reserveEntries: typeof indexed = [];
  const reserveDays = new Set<string>();
  for (const entry of onePerDay) {
    if (reserveEntries.length >= 36) break;
    if (usedIds.has(entry.photo.id)) continue;
    if (reserveDays.has(entry.dayKey)) continue;
    usedIds.add(entry.photo.id);
    reserveDays.add(entry.dayKey);
    reserveEntries.push(entry);
  }
  // Also allow secondary distinct-day photos from remaining unique pool if reserve is small.
  if (reserveEntries.length < 18) {
    for (const entry of unique) {
      if (reserveEntries.length >= 24) break;
      if (usedIds.has(entry.photo.id)) continue;
      usedIds.add(entry.photo.id);
      reserveEntries.push(entry);
    }
  }

  const ordered = [...fannedEntries, ...gridEntries, ...reserveEntries];

  return ordered.map(({ photo, galleryIndex, dayKey }) => ({
    id: photo.id,
    galleryIndex,
    dayKey,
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
