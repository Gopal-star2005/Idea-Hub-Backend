import mongoose from "mongoose";

const WithdrawalSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    feePercent: { type: Number, required: true, min: 0, max: 100 },
    feeAmount: { type: Number, required: true, min: 0 },
    finalAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "paid"],
      default: "pending",
      index: true,
    },
    requestDate: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);

export const Withdrawal =
  mongoose.models.Withdrawal ||
  mongoose.model("Withdrawal", WithdrawalSchema);
