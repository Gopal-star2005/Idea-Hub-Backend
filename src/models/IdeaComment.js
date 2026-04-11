import mongoose from "mongoose";

const IdeaCommentSchema = new mongoose.Schema(
  {
    ideaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Idea",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: undefined,
    },
  },
  { timestamps: true }
);

IdeaCommentSchema.index({ ideaId: 1, createdAt: -1 });

export const IdeaComment =
  mongoose.models.IdeaComment || mongoose.model("IdeaComment", IdeaCommentSchema);
