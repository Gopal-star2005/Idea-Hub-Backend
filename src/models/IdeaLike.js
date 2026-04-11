import mongoose from "mongoose";

const IdeaLikeSchema = new mongoose.Schema(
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

IdeaLikeSchema.index({ userId: 1, ideaId: 1 }, { unique: true });

export const IdeaLike =
  mongoose.models.IdeaLike || mongoose.model("IdeaLike", IdeaLikeSchema);
