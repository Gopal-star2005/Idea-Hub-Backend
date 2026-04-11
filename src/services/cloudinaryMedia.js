import { Readable } from "node:stream";
import {
  cloudinary,
  assertCloudinaryConfigured,
} from "../config/cloudinary.js";
import { resourceTypeForMime } from "../constants/uploadMimes.js";

function uploadFolder() {
  const f = process.env.CLOUDINARY_UPLOAD_FOLDER?.trim();
  return f || "idea-hub";
}

/**
 * Upload a buffer to Cloudinary with the correct resource_type (image / raw / video).
 * Resolves with secure_url, public_id, and resource_type (for destroy).
 */
export function uploadBufferToCloudinary({
  buffer,
  mimetype,
  originalname = "file",
}) {
  assertCloudinaryConfigured();

  const resource_type = resourceTypeForMime(mimetype);
  if (!resource_type) {
    const err = new Error("Unsupported media type for Cloudinary");
    err.statusCode = 400;
    return Promise.reject(err);
  }

  const folder = uploadFolder();
  const options = {
    folder,
    resource_type,
    use_filename: true,
    unique_filename: true,
    filename_override: sanitizeFilenameOverride(originalname, resource_type),
  };

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) {
          console.error("[cloudinary] upload failed:", error.message || error);
          const err = new Error("Upload to storage failed");
          err.statusCode = 502;
          err.cause = error;
          reject(err);
          return;
        }
        if (!result?.secure_url || !result?.public_id) {
          reject(
            Object.assign(new Error("Invalid upload response"), {
              statusCode: 502,
            })
          );
          return;
        }
        resolve({
          secure_url: result.secure_url,
          public_id: result.public_id,
          resource_type: result.resource_type || resource_type,
        });
      }
    );
    Readable.from(buffer).pipe(stream);
  });
}

function sanitizeFilenameOverride(name, resourceType) {
  const base = String(name || "file")
    .replace(/^.*[/\\]/, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 120);
  if (!base || base === "." || base === "..") {
    return resourceType === "raw" ? "document.pdf" : "upload";
  }
  return base;
}

export async function destroyCloudinaryAsset(publicId, resourceType) {
  assertCloudinaryConfigured();
  if (!publicId || typeof publicId !== "string") {
    const err = new Error("publicId is required");
    err.statusCode = 400;
    throw err;
  }
  const allowed = new Set(["image", "video", "raw"]);
  if (!allowed.has(resourceType)) {
    const err = new Error("resourceType must be image, video, or raw");
    err.statusCode = 400;
    throw err;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
    return {
      ok: result.result === "ok" || result.result === "not found",
      result: result.result,
    };
  } catch (e) {
    console.error("[cloudinary] destroy failed:", e.message || e);
    const err = new Error("Could not delete asset");
    err.statusCode = 502;
    err.cause = e;
    throw err;
  }
}
