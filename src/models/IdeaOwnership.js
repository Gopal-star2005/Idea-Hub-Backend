import mongoose from "mongoose";

/** One doc per user+idea purchase or free claim */
const IdeaOwnershipSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    ideaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Idea",
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

IdeaOwnershipSchema.index({ userId: 1, ideaId: 1 }, { unique: true });

export const IdeaOwnership =
  mongoose.models.IdeaOwnership ||
  mongoose.model("IdeaOwnership", IdeaOwnershipSchema);
