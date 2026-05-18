import { Annotation } from "@langchain/langgraph";

// Define the state that flows through all agents
export const RecruitmentState = Annotation.Root({
  // Applicant Info
  applicantId: Annotation<string>,
  name: Annotation<string>,
  email: Annotation<string>,
  phone: Annotation<string | undefined>,
  rawEmail: Annotation<string>,
  
  // Parsed Data (from Intake)
  parsedData: Annotation<any>,
  githubUrl: Annotation<string | undefined>,
  portfolioUrl: Annotation<string | undefined>,
  skills: Annotation<string[]>,
  experience: Annotation<string | undefined>,
  education: Annotation<string | undefined>,
  coverLetter: Annotation<string | undefined>,
  
  // Research Results
  githubData: Annotation<any>,
  portfolioVerified: Annotation<boolean>,
  resumeFluffDetected: Annotation<boolean>,
  verificationScores: Annotation<Record<string, number>>,
  
  // Screening Results
  technicalQuestions: Annotation<string[]>,
  technicalFitScore: Annotation<number>,
  technicalAnalysis: Annotation<string>,
  
  // Judge Results
  finalDecision: Annotation<"PROCEED" | "REJECT" | "HUMAN_REVIEW">,
  reasoning: Annotation<string>,
  employerSummary: Annotation<string>,
  
  // Coordinator Results
  interviewTime: Annotation<string | undefined>,
  meetLink: Annotation<string | undefined>,
  calendarEventId: Annotation<string | undefined>,
  
  // Scoring
  intakeScore: Annotation<number>,
  researchScore: Annotation<number>,
  screeningScore: Annotation<number>,
  totalScore: Annotation<number>,
  
  // Workflow Control
  currentStage: Annotation<string>,
  shouldReject: Annotation<boolean>,
  requiresHumanReview: Annotation<boolean>,
  
  // Messages for orchestrator
  messagesForEmployer: Annotation<string[]>,
  messagesForCandidate: Annotation<string[]>,
});

export type RecruitmentStateType = typeof RecruitmentState.State;