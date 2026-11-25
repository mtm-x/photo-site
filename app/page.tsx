import { v2 as cloudinary } from "cloudinary";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Footer } from "./components/footer";
import { Gallery, type Photo } from "./components/gallery";

export const metadata: Metadata = {
  title: "Thamaraimanalan M — Photography",
  description: "Photography by Thamaraimanalan M.",
};

export const instant = false;

type CloudinaryPhotoResource = {
  public_id: string;
  secure_url: string;
  width: number;
  height: number;
  tags?: string[];
};

const CLOUDINARY_UPLOAD_SEGMENT = "/image/upload/";

function buildCloudinaryUrl(url: string, transforms: string): string {
  const idx = url.indexOf(CLOUDINARY_UPLOAD_SEGMENT);
  if (idx === -1) return url;
  const prefix = url.slice(0, idx + CLOUDINARY_UPLOAD_SEGMENT.length);
  const suffix = url.slice(idx + CLOUDINARY_UPLOAD_SEGMENT.length);
  return `${prefix}${transforms}/${suffix}`;
}

async function getPhotos(): Promise<Photo[]> {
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
      const thumb600 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_600,c_limit",
      );
      const thumb900 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_900,c_limit",
      );
      const thumb1200 = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_1200,c_limit",
      );
      const lightboxUrl = buildCloudinaryUrl(
        photo.secure_url,
        "f_auto,q_auto:good,w_2048,c_limit",
      );

      return {
        id: photo.public_id,
        url: lightboxUrl,
        thumbUrl: thumb900,
        thumbSrcSet: `${thumb600} 600w, ${thumb900} 900w, ${thumb1200} 1200w`,
        publicId: photo.public_id,
        width: photo.width,
        height: photo.height,
        alt: photo.public_id.split("/").pop() || "Photography",
        tags: photo.tags || [],
      };
    });
  } catch (error) {
    console.error("Failed to fetch photography from Cloudinary:", error);
    return [];
  }
}

export default async function PhotographyPage() {
  await connection();
  const photos = await getPhotos();

  return (
    <div id="top" className="site-shell min-h-screen bg-black text-[#ebe6dd] selection:bg-[#c59b6d] selection:text-black">
      {/* Page-level container with safe margins on all 4 corners */}
      <div className="w-full mx-auto px-6 sm:px-12 md:px-16 lg:px-20 xl:px-24">
        <main>
          {photos.length > 0 ? (
            <Gallery photos={photos} />
          ) : (
            <div className="empty-state py-40 text-center font-mono text-xs uppercase tracking-widest text-[#8c877d]">
              No photographs found
            </div>
          )}
        </main>
        <Footer />
      </div>
    </div>
  );
}
