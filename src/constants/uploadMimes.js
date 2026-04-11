/** Max single-file size (multer ceiling); per-type limits applied after upload. */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

/** mimetype → Cloudinary resource_type */
export const MIME_TO_RESOURCE_TYPE = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/gif": "image",
  "image/webp": "image",
  "image/svg+xml": "image",
  "application/pdf": "raw",
  "video/mp4": "video",
  "video/webm": "video",
  "video/quicktime": "video",
  "video/x-msvideo": "video",
};

const allowedMimes = new Set(Object.keys(MIME_TO_RESOURCE_TYPE));

export function isAllowedUploadMime(mimetype) {
  return allowedMimes.has(mimetype);
}

export function resourceTypeForMime(mimetype) {
  return MIME_TO_RESOURCE_TYPE[mimetype] || null;
}

export function maxBytesForMime(mimetype) {
  const rt = resourceTypeForMime(mimetype);
  if (rt === "image") return MAX_IMAGE_BYTES;
  if (rt === "raw") return MAX_RAW_BYTES;
  if (rt === "video") return MAX_VIDEO_BYTES;
  return 0;
}
