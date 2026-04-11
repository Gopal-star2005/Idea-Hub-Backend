import mongoose from "mongoose";

const EducationSchema = new mongoose.Schema(
  {
    degree: { type: String, trim: true, maxlength: 120, default: "" },
    field: { type: String, trim: true, maxlength: 120, default: "" },
    institution: { type: String, trim: true, maxlength: 200, default: "" },
    year: { type: String, trim: true, maxlength: 20, default: "" },
  },
  { _id: false }
);

const SocialLinksSchema = new mongoose.Schema(
  {
    portfolio: { type: String, trim: true, default: "" },
    linkedin: { type: String, trim: true, default: "" },
    github: { type: String, trim: true, default: "" },
    twitter: { type: String, trim: true, default: "" },
    googleScholar: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    /** Public handle; unique, lowercase in DB */
    username: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
      unique: true,
      minlength: 3,
      maxlength: 30,
      match: /^[a-z0-9_]+$/,
    },
    password: { type: String, required: true, select: false },
    /** Platform: user | admin */
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
      index: true,
    },
    profilePhoto: { type: String, trim: true, default: "" },
    coverPhoto: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    bio: {
      type: String,
      trim: true,
      default: "",
      validate: {
        validator(value) {
          if (!value) return true;
          const words = value.trim().split(/\s+/).filter(Boolean);
          return words.length <= 100;
        },
        message: "Bio must be at most 100 words",
      },
    },
    /** UI profile "role" (student / mentor / …) — not admin */
    profileRole: {
      type: String,
      enum: [
        "",
        "student",
        "mentor_guide_professor_teacher",
        "industrialists_employee",
      ],
      default: "",
    },
    highestEducation: {
      type: String,
      enum: [
        "",
        "high_school",
        "diploma",
        "bachelor",
        "master",
        "doctorate",
        "post_doctorate",
        "other",
      ],
      default: "",
    },
    institution: { type: String, trim: true, default: "" },
    education: { type: [EducationSchema], default: [] },
    skills: { type: [String], default: [] },
    socialLinks: { type: SocialLinksSchema, default: () => ({}) },
    isPublic: { type: Boolean, default: true },
    paidContact: { type: Boolean, default: false },
    /** When profile is private, viewers pay this (₹) once to see full details (0 = preview only, no paid unlock). */
    profileUnlockPrice: { type: Number, default: 0, min: 0, max: 500_000 },
    upiId: { type: String, trim: true, default: "" },
    bankAccount: { type: String, trim: true, default: "" },
    bankIfsc: { type: String, trim: true, default: "" },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpires: { type: Date, default: null },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model("User", UserSchema);
