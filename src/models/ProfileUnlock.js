import mongoose from "mongoose";

/** Records that buyer paid to view a private profile */
const ProfileUnlockSchema = new mongoose.Schema(
  {
    viewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    profileUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amountPaid: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

ProfileUnlockSchema.index({ viewerId: 1, profileUserId: 1 }, { unique: true });

export const ProfileUnlock =
  mongoose.models.ProfileUnlock ||
  mongoose.model("ProfileUnlock", ProfileUnlockSchema);
