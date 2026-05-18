import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // Main applicants table
  applicants: defineTable({
    // Basic Info
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    
    // Application Data
    rawEmail: v.string(), // Original email content
    parsedData: v.optional(v.any()), // Structured JSON from Intake
    
    // Links
    githubUrl: v.optional(v.string()),
    portfolioUrl: v.optional(v.string()),
    
    // Skills & Experience
    skills: v.optional(v.array(v.string())),
    experience: v.optional(v.string()),
    education: v.optional(v.string()),
    
    // Status Tracking
    status: v.string(), // PENDING | INTAKE | RESEARCH | SCREENING | JUDGING | REVIEW | SCHEDULED | REJECTED | ACCEPTED
    currentStage: v.string(),
    
    // Scores (per agent)
    intakeScore: v.optional(v.number()),
    researchScore: v.optional(v.number()),
    screeningScore: v.optional(v.number()),
    totalScore: v.number(),
    
    // Verification Data
    githubData: v.optional(v.any()),
    verificationResults: v.optional(v.any()),
    
    // Screening Results
    technicalQuestions: v.optional(v.array(v.string())),
    technicalFitScore: v.optional(v.number()),
    
    // Judge Decision
    finalDecision: v.optional(v.string()), // PROCEED | REJECT | HUMAN_REVIEW
    judgeSummary: v.optional(v.string()),
    reasoning: v.optional(v.string()),
    
    // Interview Scheduling
    interviewScheduled: v.optional(v.boolean()),
    interviewTime: v.optional(v.string()),
    meetLink: v.optional(v.string()),
    calendarEventId: v.optional(v.string()),
    
    // HITL
    requiresHumanReview: v.optional(v.boolean()),
    humanReviewDecision: v.optional(v.string()),
    slackMessageTs: v.optional(v.string()),
    
    // Timestamps
    createdAt: v.string(),
    updatedAt: v.string(),
  })
    .index("by_email", ["email"])
    .index("by_status", ["status"])
    .index("by_created", ["createdAt"]),

  // Audit logs for compliance
  audit_logs: defineTable({
    applicantId: v.id("applicants"),
    applicantEmail: v.string(),
    applicantName: v.string(),
    
    stage: v.string(), // intake | research | screening | judge | coordinator
    action: v.string(),
    
    input: v.optional(v.any()),
    output: v.optional(v.any()),
    
    score: v.optional(v.number()),
    reasoning: v.optional(v.string()),
    
    agentName: v.string(),
    
    timestamp: v.string(),
  })
    .index("by_applicant", ["applicantId"])
    .index("by_stage", ["stage"])
    .index("by_timestamp", ["timestamp"]),

  // Email logs
  email_logs: defineTable({
    applicantId: v.optional(v.id("applicants")),
    recipient: v.string(),
    subject: v.string(),
    body: v.string(),
    type: v.string(), // application_received | rejected | review_needed | interview_invitation | interview_brief
    sentAt: v.string(),
    success: v.boolean(),
    error: v.optional(v.string()),
  })
    .index("by_applicant", ["applicantId"])
    .index("by_type", ["type"]),
});