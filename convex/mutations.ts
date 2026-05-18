import { mutation } from "./_generated/server";
import { v } from "convex/values";

// Create new applicant
export const createApplicant = mutation({
  args: {
    name: v.string(),
    email: v.string(),
    rawEmail: v.string(),
    phone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    
    return await ctx.db.insert("applicants", {
      name: args.name,
      email: args.email,
      rawEmail: args.rawEmail,
      phone: args.phone,
      status: "PENDING",
      currentStage: "intake",
      totalScore: 0,
      createdAt: now,
      updatedAt: now,
    });
  },
});

// Update applicant status
export const updateApplicant = mutation({
  args: {
    id: v.id("applicants"),
    updates: v.any(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      ...args.updates,
      updatedAt: new Date().toISOString(),
    });
  },
});

// Add audit log
export const addAuditLog = mutation({
  args: {
    applicantId: v.id("applicants"),
    applicantEmail: v.string(),
    applicantName: v.string(),
    stage: v.string(),
    action: v.string(),
    agentName: v.string(),
    input: v.optional(v.any()),
    output: v.optional(v.any()),
    score: v.optional(v.number()),
    reasoning: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("audit_logs", {
      ...args,
      timestamp: new Date().toISOString(),
    });
  },
});

// Log email
export const logEmail = mutation({
  args: {
    applicantId: v.optional(v.id("applicants")),
    recipient: v.string(),
    subject: v.string(),
    body: v.string(),
    type: v.string(),
    success: v.boolean(),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("email_logs", {
      ...args,
      sentAt: new Date().toISOString(),
    });
  },
});

// Update human review decision
export const updateHumanReview = mutation({
  args: {
    id: v.id("applicants"),
    decision: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      humanReviewDecision: args.decision,
      status: args.decision === "APPROVE" ? "JUDGING" : "REJECTED",
      updatedAt: new Date().toISOString(),
    });
  },
});