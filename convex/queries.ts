import { query } from "./_generated/server";
import { v } from "convex/values";

// Get applicant by email
export const getApplicantByEmail = query({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("applicants")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
  },
});

// Get applicant by ID
export const getApplicant = query({
  args: { id: v.id("applicants") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// Get audit logs for applicant
export const getAuditLogs = query({
  args: { applicantId: v.id("applicants") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("audit_logs")
      .withIndex("by_applicant", (q) => q.eq("applicantId", args.applicantId))
      .collect();
  },
});

// Get all pending applicants
export const getPendingApplicants = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query("applicants")
      .withIndex("by_status", (q) => q.eq("status", "PENDING"))
      .collect();
  },
});