export interface ExifData {
  camera?: string;
  exposure?: string;
  captured?: string;
}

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

/** Builds clean camera / exposure / date strings from Cloudinary EXIF / media_metadata. */
export function formatExif(
  meta: Record<string, string | number | undefined> | undefined,
): ExifData {
  if (!meta) return {};

  const make = String(meta.Make ?? "").trim();
  const model = String(meta.Model ?? "").trim();
  const makeWord = make.split(/\s+/)[0]?.toLowerCase() ?? "";
  const camera =
    model && makeWord && !model.toLowerCase().includes(makeWord)
      ? `${make} ${model}`
      : model || make || undefined;

  const focal35 = parseExifNumber(
    meta.FocalLengthIn35mmFormat ?? meta.FocalLengthIn35mmFilm,
  );
  const focal = focal35 ?? parseExifNumber(meta.FocalLength);
  const aperture = parseExifNumber(meta.FNumber ?? meta.ApertureValue);
  const shutter = formatShutter(meta.ExposureTime);
  const iso = parseExifNumber(
    meta.ISO ?? meta.ISOSpeed ?? meta.ISOSpeedRatings ?? meta.PhotographicSensitivity,
  );

  const exposure = [
    focal ? `${Math.round(focal)}MM` : undefined,
    aperture ? `F/${trimNumber(aperture)}` : undefined,
    shutter,
    iso ? `ISO ${Math.round(iso)}` : undefined,
  ].filter(Boolean);

  const dateMatch = String(
    meta.DateTimeOriginal ?? meta.CreateDate ?? meta.ModifyDate ?? "",
  ).match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})/);

  return {
    camera: camera ? camera.toUpperCase() : undefined,
    exposure: exposure.length ? exposure.join(" · ") : undefined,
    captured: dateMatch ? `${dateMatch[1]}.${dateMatch[2]}.${dateMatch[3]}` : undefined,
  };
}
