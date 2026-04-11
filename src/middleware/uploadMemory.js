import multer from "multer";
import {
  MAX_VIDEO_BYTES,
  isAllowedUploadMime,
} from "../constants/uploadMimes.js";

const storage = multer.memoryStorage();

export {
  MAX_VIDEO_BYTES,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  resourceTypeForMime,
  maxBytesForMime,
} from "../constants/uploadMimes.js";

export const uploadFile = multer({
  storage,
  limits: {
    files: 1,
    fileSize: MAX_VIDEO_BYTES,
  },
  fileFilter(_req, file, cb) {
    if (isAllowedUploadMime(file.mimetype)) {
      return cb(null, true);
    }
    const err = new Error(
      "Invalid file type. Allowed: images, video, PDF, and common Office documents"
    );
    err.code = "INVALID_FILE_TYPE";
    cb(err);
  },
});
