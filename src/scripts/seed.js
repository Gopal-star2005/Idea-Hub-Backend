import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { User } from "../models/User.js";
import { Wallet } from "../models/Wallet.js";
import { Idea } from "../models/Idea.js";
import { Transaction } from "../models/Transaction.js";
import { Withdrawal } from "../models/Withdrawal.js";
import { IdeaOwnership } from "../models/IdeaOwnership.js";

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

async function seed() {
  await connectDB();
  await Promise.all([
    User.deleteMany({}),
    Wallet.deleteMany({}),
    Idea.deleteMany({}),
    Transaction.deleteMany({}),
    Withdrawal.deleteMany({}),
    IdeaOwnership.deleteMany({}),
  ]);

  const hash = await bcrypt.hash("Password123!", 10);

  const users = await User.create([
    {
      name: "Admin User",
      username: "admin_user",
      email: "admin@hub.test",
      password: hash,
      role: "admin",
      upiId: "admin@upi",
      bankAccount: "",
      bankIfsc: "",
    },
    {
      name: "Alice Creator",
      username: "alice_creator",
      email: "alice@hub.test",
      password: hash,
      role: "user",
      upiId: "alice@paytm",
      bankAccount: "1234567890",
      bankIfsc: "HDFC0001234",
    },
    {
      name: "Bob Creator",
      username: "bob_creator",
      email: "bob@hub.test",
      password: hash,
      role: "user",
      upiId: "bob@ybl",
      bankAccount: "",
      bankIfsc: "",
    },
    {
      name: "Carol Buyer",
      username: "carol_buyer",
      email: "carol@hub.test",
      password: hash,
      role: "user",
      upiId: "carol@upi",
      bankAccount: "",
      bankIfsc: "",
    },
    {
      name: "Dan Buyer",
      username: "dan_buyer",
      email: "dan@hub.test",
      password: hash,
      role: "user",
      upiId: "",
      bankAccount: "9988776655",
      bankIfsc: "SBIN0001111",
    },
    {
      name: "Eve Mixed",
      email: "eve@hub.test",
      password: hash,
      role: "user",
      upiId: "eve@phonepe",
      bankAccount: "",
      bankIfsc: "",
    },
    {
      name: "Frank Creator",
      username: "frank_creator",
      email: "frank@hub.test",
      password: hash,
      role: "user",
      upiId: "frank@upi",
      bankAccount: "",
      bankIfsc: "",
    },
  ]);

  const [admin, alice, bob, carol, dan, eve, frank] = users;

  await Wallet.create(
    users.map((u) => ({
      userId: u._id,
      availableBalance: 0,
      pendingBalance: 0,
      lastWithdrawalDate: null,
    }))
  );

  const ideasData = [
    {
      title: "Micro-SaaS for local salons",
      description: "Booking + reminders for small salons. MVP scope and pricing.",
      category: "startup",
      level: "beginner",
      price: 49,
      isFree: false,
      creatorId: alice._id,
      files: [{ name: "outline.pdf", url: "https://example.com/files/salon.pdf", mimeType: "application/pdf" }],
      approvalStatus: "approved",
    },
    {
      title: "Campus lost & found app",
      description: "Photo posts, claim flow, moderation checklist.",
      category: "project",
      level: "beginner",
      price: 0,
      isFree: true,
      creatorId: alice._id,
      files: [{ name: "slides.pptx", url: "https://example.com/files/lostfound.pptx", mimeType: "application/vnd.ms-powerpoint" }],
      approvalStatus: "approved",
    },
    {
      title: "Literature review template — ML in healthcare",
      description: "Section structure, search strings, inclusion criteria.",
      category: "research",
      level: "intermediate",
      price: 199,
      isFree: false,
      creatorId: bob._id,
      files: [{ name: "template.pdf", url: "https://example.com/files/litreview.pdf", mimeType: "application/pdf" }],
      approvalStatus: "approved",
    },
    {
      title: "API rate-limiter as a product",
      description: "Redis-backed tiers, dashboard, Stripe hooks.",
      category: "startup",
      level: "advanced",
      price: 799,
      isFree: false,
      creatorId: bob._id,
      files: [],
      approvalStatus: "approved",
    },
    {
      title: "Arduino soil moisture logger",
      description: "Parts list, wiring, sketch, CSV export.",
      category: "project",
      level: "beginner",
      price: 75,
      isFree: false,
      creatorId: frank._id,
      files: [{ name: "sketch.ino", url: "https://example.com/files/soil.ino", mimeType: "text/plain" }],
      approvalStatus: "approved",
    },
    {
      title: "Open dataset: urban noise samples",
      description: "Recording protocol and labeled clips (placeholder URLs).",
      category: "research",
      level: "intermediate",
      price: 0,
      isFree: true,
      creatorId: frank._id,
      files: [{ name: "readme.txt", url: "https://example.com/files/noise-readme.txt", mimeType: "text/plain" }],
      approvalStatus: "approved",
    },
    {
      title: "B2B invoice reminder bot",
      description: "Email sequences, escalation rules, CRM export.",
      category: "startup",
      level: "intermediate",
      price: 350,
      isFree: false,
      creatorId: alice._id,
      files: [],
      approvalStatus: "approved",
    },
    {
      title: "Pending moderation idea",
      description: "This one waits for admin approval.",
      category: "project",
      level: "advanced",
      price: 120,
      isFree: false,
      creatorId: eve._id,
      files: [],
      approvalStatus: "pending",
    },
    {
      title: "Free design tokens starter",
      description: "CSS variables + Figma sync notes.",
      category: "project",
      level: "beginner",
      price: 0,
      isFree: true,
      creatorId: eve._id,
      files: [],
      approvalStatus: "approved",
    },
    {
      title: "Research ethics checklist",
      description: "IRB-oriented checklist for student projects.",
      category: "research",
      level: "beginner",
      price: 25,
      isFree: false,
      creatorId: bob._id,
      files: [],
      approvalStatus: "approved",
    },
    {
      title: "Marketplace for used lab gear",
      description: "Trust, shipping, dispute flow for niche equipment.",
      category: "startup",
      level: "advanced",
      price: 2500,
      isFree: false,
      creatorId: frank._id,
      files: [{ name: "deck.pdf", url: "https://example.com/files/labgear.pdf", mimeType: "application/pdf" }],
      approvalStatus: "approved",
    },
    {
      title: "CLI tool: batch rename photos",
      description: "Node script with EXIF date patterns.",
      category: "project",
      level: "intermediate",
      price: 0,
      isFree: true,
      creatorId: dan._id,
      files: [],
      approvalStatus: "approved",
    },
  ];

  const DOMAIN_ROTATION = [
    "CSE-Core",
    "IT",
    "CSE-AI/ML",
    "CST",
    "ECE",
    "EEE",
    "Mechanical",
    "Civil",
    "ECS",
    "EE",
  ];

  const ideasPayload = ideasData.map((row, i) => ({
    ...row,
    branch: row.branch?.trim() ? row.branch : DOMAIN_ROTATION[i % DOMAIN_ROTATION.length],
  }));

  const ideas = await Idea.create(ideasPayload);

  const paidApproved = ideas.filter((i) => !i.isFree && i.approvalStatus === "approved");
  const ideaByTitle = (t) => ideas.find((i) => i.title === t);

  const salon = ideaByTitle("Micro-SaaS for local salons");
  const lit = ideaByTitle("Literature review template — ML in healthcare");
  const rate = ideaByTitle("API rate-limiter as a product");
  const soil = ideaByTitle("Arduino soil moisture logger");
  const invoice = ideaByTitle("B2B invoice reminder bot");

  function split(amount) {
    let r = 0.3;
    if (amount >= 1000 && amount <= 5000) r = 0.15;
    else if (amount >= 500) r = 0.2;
    else if (amount >= 250) r = 0.22;
    else if (amount >= 100) r = 0.25;
    else if (amount >= 10) r = 0.3;
    const platformCommission = Math.round(amount * r * 100) / 100;
    const creatorEarning = Math.round((amount - platformCommission) * 100) / 100;
    return { platformCommission, creatorEarning };
  }

  const txSpecs = [
    { idea: salon, buyer: carol, creator: alice, amount: salon.price },
    { idea: lit, buyer: dan, creator: bob, amount: lit.price },
    { idea: rate, buyer: carol, creator: bob, amount: rate.price },
    { idea: soil, buyer: eve, creator: frank, amount: soil.price },
    { idea: invoice, buyer: dan, creator: alice, amount: invoice.price },
  ];

  for (const spec of txSpecs) {
    const { platformCommission, creatorEarning } = split(spec.amount);
    const payoutReleaseAt = new Date(Date.now() + FIVE_DAYS_MS);
    await IdeaOwnership.create({ userId: spec.buyer._id, ideaId: spec.idea._id });
    await Transaction.create({
      buyerId: spec.buyer._id,
      ideaId: spec.idea._id,
      creatorId: spec.creator._id,
      amount: spec.amount,
      platformCommission,
      creatorEarning,
      payoutReleaseAt,
      payoutReleased: false,
    });
    const w = await Wallet.findOne({ userId: spec.creator._id });
    w.pendingBalance = Math.round((w.pendingBalance + creatorEarning) * 100) / 100;
    await w.save();
  }

  const aliceWallet = await Wallet.findOne({ userId: alice._id });
  aliceWallet.availableBalance = 500;
  aliceWallet.pendingBalance = Math.max(0, aliceWallet.pendingBalance - 0);
  await aliceWallet.save();

  const bobWallet = await Wallet.findOne({ userId: bob._id });
  bobWallet.availableBalance = 800;
  await bobWallet.save();

  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  aliceWallet.lastWithdrawalDate = eightDaysAgo;
  await aliceWallet.save();

  await Withdrawal.create([
    {
      userId: alice._id,
      amount: 150,
      feePercent: 3,
      feeAmount: 4.5,
      finalAmount: 145.5,
      status: "pending",
      requestDate: new Date(),
    },
    {
      userId: bob._id,
      amount: 200,
      feePercent: 4,
      feeAmount: 8,
      finalAmount: 192,
      status: "pending",
      requestDate: new Date(),
    },
    {
      userId: alice._id,
      amount: 100,
      feePercent: 2,
      feeAmount: 2,
      finalAmount: 98,
      status: "approved",
      requestDate: new Date(Date.now() - 86400000),
    },
  ]);

  const approvedW = await Withdrawal.findOne({ status: "approved" });
  if (approvedW) {
    aliceWallet.availableBalance = Math.round((aliceWallet.availableBalance - 100) * 100) / 100;
    await aliceWallet.save();
  }

  console.log("Seed complete.");
  console.log("Login admin: admin@hub.test / Password123!");
  console.log("Login user: alice@hub.test / Password123!");
  await mongoose.disconnect();
}

seed().catch((e) => {
  console.error(e);
  process.exit(1);
});
