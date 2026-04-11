import mongoose from "mongoose";

const TransactionSchema = new mongoose.Schema(
  {
    buyerId: {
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
    creatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    platformCommission: { type: Number, required: true, min: 0 },
    creatorEarning: { type: Number, required: true, min: 0 },
    /** When creator earning becomes movable to available balance */
    payoutReleaseAt: { type: Date, required: true },
    payoutReleased: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

TransactionSchema.index({ creatorId: 1, payoutReleased: 1, payoutReleaseAt: 1 });

export const Transaction =
  mongoose.models.Transaction ||
  mongoose.model("Transaction", TransactionSchema);
