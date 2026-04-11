import { v2 as cloudinary } from "cloudinary";

/**
 * Single env var — do not split into CLOUDINARY_API_KEY / API_SECRET / CLOUD_NAME.
 * Format: cloudinary://<api_key>:<api_secret>@<cloud_name>
 */
const cloudinaryUrl = process.env.CLOUDINARY_URL?.trim();

if (cloudinaryUrl) {
  cloudinary.config({ cloudinary_url: cloudinaryUrl });
} else {
  cloudinary.config({});
}

export function isCloudinaryConfigured() {
  return Boolean(cloudinaryUrl);
}

export function assertCloudinaryConfigured() {
  if (!cloudinaryUrl) {
    const err = new Error("File uploads are not configured (set CLOUDINARY_URL)");
    err.statusCode = 503;
    throw err;
  }
}

export { cloudinary };
