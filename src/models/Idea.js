import mongoose from "mongoose";

const FileSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: "" },
    url: { type: String, required: true, trim: true },
    mimeType: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const IdeaComponentsSchema = new mongoose.Schema(
  {
    hardware: { type: [String], default: [] },
    software: { type: [String], default: [] },
  },
  { _id: false }
);

const IdeaSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    category: {
      type: String,
      enum: ["startup", "project", "research"],
      required: true,
      index: true,
    },
    level: {
      type: String,
      enum: ["beginner", "intermediate", "advanced"],
      required: true,
      index: true,
    },
    /** Display type aligned with GitHub UI */
    ideaType: {
      type: String,
      enum: ["", "Startup Idea", "Project", "Research"],
      default: "",
      index: true,
    },
    tags: { type: [String], default: [] },
    branch: { type: String, trim: true, default: "" },
    views: { type: Number, default: 0, min: 0 },
    likes: { type: Number, default: 0, min: 0 },
    comments: { type: Number, default: 0, min: 0 },
    price: { type: Number, default: 0, min: 0 },
    isFree: { type: Boolean, default: true, index: true },
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    files: { type: [FileSchema], default: [] },
    /** Ordered implementation / rollout steps (creator-provided) */
    steps: { type: [String], default: [] },
    advantages: { type: [String], default: [] },
    limitations: { type: [String], default: [] },
    futureScope: { type: String, trim: true, default: "", maxlength: 4000 },
    /** Legacy single field; prefer components.hardware / components.software */
    hardwareSoftware: { type: String, trim: true, default: "", maxlength: 4000 },
    components: {
      type: IdeaComponentsSchema,
      default: () => ({ hardware: [], software: [] }),
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
  },
  { timestamps: true }
);

export const Idea = mongoose.models.Idea || mongoose.model("Idea", IdeaSchema);
