import { v2 as cloudinary } from "cloudinary";
import { cacheLife } from "next/cache";
import { formatExif, type ExifData } from "../../lib/exif";

const PUBLIC_ID_PATTERN = /^[A-Za-z0-9/_.-]{1,200}$/;

async function getCachedExif(publicId: string): Promise<ExifData | null> {
  "use cache";
  cacheLife("days");

  const cloudName =
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) return null;

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  try {
    const resource = (await cloudinary.api.resource(publicId, {
      media_metadata: true,
      exif: true,
    })) as {
      asset_folder?: string;
      image_metadata?: Record<string, string | number | undefined>;
      media_metadata?: Record<string, string | number | undefined>;
      exif?: Record<string, string | number | undefined>;
    };

    const merged = {
      ...(resource.exif ?? {}),
      ...(resource.image_metadata ?? {}),
      ...(resource.media_metadata ?? {}),
    };

    const formatted = formatExif(merged);
    if (!formatted.camera && !formatted.exposure && !formatted.captured) {
      return null;
    }
    return formatted;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const publicId = searchParams.get("publicId")?.trim() ?? "";

  if (!publicId || !PUBLIC_ID_PATTERN.test(publicId) || publicId.includes("..")) {
    return Response.json({ exif: null }, { status: 400 });
  }

  const exif = await getCachedExif(publicId);
  return Response.json(
    { exif },
    {
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
