import express from "express";
import multer from "multer";
import { requireAuth } from "../middleware/auth.js";
import {
  uploadFile,
  maxBytesForMime,
} from "../middleware/uploadMemory.js";
import {
  uploadBufferToCloudinary,
  destroyCloudinaryAsset,
} from "../services/cloudinaryMedia.js";
import { isCloudinaryConfigured } from "../config/cloudinary.js";

const router = express.Router();

function handleMulterSingle(req, res, next) {
  uploadFile.single("file")(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "File too large",
          details: "Maximum size depends on type (images and PDFs have lower limits than video)",
        });
      }
      return res.status(400).json({ error: err.message });
    }

    if (err.code === "INVALID_FILE_TYPE") {
      return res.status(400).json({ error: err.message });
    }

    return next(err);
  });
}

function validateSize(req, res, next) {
  if (!req.file) {
    return res.status(400).json({
      error: "No file uploaded",
      details: 'Send one file under the form field name "file" (multipart/form-data)',
    });
  }

  const max = maxBytesForMime(req.file.mimetype);
  if (req.file.size > max) {
    return res.status(400).json({
      error: "File too large for this type",
      details: `Max ${Math.round(max / (1024 * 1024))}MB for this file type`,
    });
  }

  next();
}

router.post(
  "/",
  requireAuth(true),
  (req, res, next) => {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        error: "File uploads are not configured",
        details: "Set CLOUDINARY_URL on the server",
      });
    }
    next();
  },
  handleMulterSingle,
  validateSize,
  async (req, res) => {
    try {
      const { buffer, mimetype, originalname } = req.file;
      const uploaded = await uploadBufferToCloudinary({
        buffer,
        mimetype,
        originalname,
      });
      return res.status(201).json({
        secure_url: uploaded.secure_url,
        public_id: uploaded.public_id,
        resource_type: uploaded.resource_type,
      });
    } catch (e) {
      const status = e.statusCode || 500;
      if (status >= 500) console.error(e);
      return res.status(status).json({
        error: e.message || "Upload failed",
      });
    }
  }
);

/**
 * Delete by public_id. Client should send the resource_type returned from POST / (needed by Cloudinary API).
 * Body: { "publicId": "idea-hub/xxx", "resourceType": "image" | "video" | "raw" }
 */
router.post("/destroy", requireAuth(true), async (req, res) => {
  try {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        error: "File uploads are not configured",
        details: "Set CLOUDINARY_URL on the server",
      });
    }

    const publicId = String(req.body?.publicId || "").trim();
    const resourceType = String(req.body?.resourceType || "").trim();

    if (!publicId) {
      return res.status(400).json({ error: "publicId is required" });
    }
    if (!["image", "video", "raw"].includes(resourceType)) {
      return res.status(400).json({
        error: "resourceType is required",
        details: "Use the resource_type value returned when you uploaded (image, video, or raw)",
      });
    }

    const out = await destroyCloudinaryAsset(publicId, resourceType);
    return res.json({ ok: out.ok, result: out.result });
  } catch (e) {
    const status = e.statusCode || 500;
    if (status >= 500) console.error(e);
    return res.status(status).json({
      error: e.message || "Delete failed",
    });
  }
});

export default router;
