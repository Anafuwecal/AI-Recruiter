import { RecruitmentStateType } from "../graph/state";
import { IntakeAgent } from "../agents/intake";
import { ResearcherAgent } from "../agents/researcher";
import { ScreenerAgent } from "../agents/screener";
import { JudgeAgent } from "../agents/judge";
import { CoordinatorAgent } from "../agents/coordinator";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { sendEmail, EmailType } from "../tools/email";

export class Orchestrator {
  private convex: ConvexHttpClient;
  private intakeAgent: IntakeAgent;
  private researcherAgent: ResearcherAgent;
  private screenerAgent: ScreenerAgent;
  private judgeAgent: JudgeAgent;
  private coordinatorAgent: CoordinatorAgent;
  
  constructor() {
    this.convex = new ConvexHttpClient(process.env.CONVEX_URL!);
    this.intakeAgent = new IntakeAgent();
    this.researcherAgent = new ResearcherAgent();
    this.screenerAgent = new ScreenerAgent();
    this.judgeAgent = new JudgeAgent();
    this.coordinatorAgent = new CoordinatorAgent();
  }
  
  async processApplication(rawEmail: string, candidateEmail: string): Promise<void> {
    console.log(`🎯 Orchestrator: Starting application process for ${candidateEmail}`);
    
    let applicantId: any;
    let state: Partial<RecruitmentStateType> = {
      rawEmail,
      email: candidateEmail,
      totalScore: 0,
      currentStage: "intake",
      shouldReject: false,
      requiresHumanReview: false,
      messagesForEmployer: [],
      messagesForCandidate: [],
    };
    
    try {
      // ============================================
      // STAGE 1: INTAKE AGENT
      // ============================================
      console.log("📥 Stage 1: Intake Agent");
      
      const intakeResult = await this.intakeAgent.process(rawEmail);
      
      // Create applicant in database
      applicantId = await this.convex.mutation(api.mutations.createApplicant, {
        name: intakeResult.data.name,
        email: intakeResult.data.email,
        rawEmail,
        phone: intakeResult.data.phone,
      });
      
      // Update state
      state = {
        ...state,
        applicantId,
        name: intakeResult.data.name,
        email: intakeResult.data.email,
        phone: intakeResult.data.phone,
        parsedData: intakeResult.data,
        githubUrl: intakeResult.data.githubUrl,
        portfolioUrl: intakeResult.data.portfolioUrl,
        skills: intakeResult.data.skills,
        experience: intakeResult.data.experience,
        education: intakeResult.data.education,
        coverLetter: intakeResult.data.coverLetter,
        intakeScore: intakeResult.score,
        totalScore: intakeResult.score,
      };
      
      // Log to audit
      await this.convex.mutation(api.mutations.addAuditLog, {
        applicantId,
        applicantEmail: state.email!,
        applicantName: state.name!,
        stage: "intake",
        action: "parse_application",
        agentName: "IntakeAgent",
        output: intakeResult.data,
        score: intakeResult.score,
        reasoning: intakeResult.reasoning,
      });
      
      // Update applicant in DB
      await this.convex.mutation(api.mutations.updateApplicant, {
        id: applicantId,
        updates: {
          parsedData: intakeResult.data,
          githubUrl: intakeResult.data.githubUrl,
          portfolioUrl: intakeResult.data.portfolioUrl,
          skills: intakeResult.data.skills,
          experience: intakeResult.data.experience,
          education: intakeResult.data.education,
          intakeScore: intakeResult.score,
          totalScore: state.totalScore,
          status: "INTAKE",
          currentStage: "intake",
        },
      });
      
      // 🚨 INSTANT REJECT CHECK
      if (state.totalScore! < 10) {
        await this.handleRejection(
          applicantId,
          state,
          "Failed intake screening (insufficient information)"
        );
        return;
      }
      
      // Send notification to employer
      await this.sendEmployerNotification(state, "new_application");
      
      // ============================================
      // STAGE 2: RESEARCHER AGENT
      // ============================================
      console.log("🔍 Stage 2: Researcher Agent");
      
      const researchResult = await this.researcherAgent.process(state.parsedData);
      
      state = {
        ...state,
        githubData: researchResult.githubData,
        verificationScores: researchResult.verificationResults,
        portfolioVerified: researchResult.verificationResults.portfolioVerified,
        resumeFluffDetected: researchResult.verificationResults.resumeFluffDetected,
        researchScore: researchResult.score,
        totalScore: state.totalScore! + researchResult.score,
        currentStage: "research",
      };
      
      // Log to audit
      await this.convex.mutation(api.mutations.addAuditLog, {
        applicantId,
        applicantEmail: state.email!,
        applicantName: state.name!,
        stage: "research",
        action: "verify_claims",
        agentName: "ResearcherAgent",
        output: researchResult,
        score: researchResult.score,
        reasoning: researchResult.reasoning,
      });
      
      // Update DB
      await this.convex.mutation(api.mutations.updateApplicant, {
        id: applicantId,
        updates: {
          githubData: researchResult.githubData,
          verificationResults: researchResult.verificationResults,
          researchScore: researchResult.score,
          totalScore: state.totalScore,
          status: "RESEARCHING",
          currentStage: "research",
        },
      });
      
      // 🚨 INSTANT REJECT CHECK
      if (state.totalScore! < 20) {
        await this.handleRejection(
          applicantId,
          state,
          "Failed verification (unverified claims or insufficient evidence)"
        );
        return;
      }
      
      // ============================================
      // STAGE 3: SCREENER AGENT
      // ============================================
      console.log("📊 Stage 3: Screener Agent");
      
      const screeningResult = await this.screenerAgent.process(
        state.parsedData,
        state.githubData,
        state.verificationScores
      );
      
      state = {
        ...state,
        technicalQuestions: screeningResult.result.technicalQuestions,
        technicalFitScore: screeningResult.result.technicalFitScore,
        technicalAnalysis: screeningResult.result.analysis,
        screeningScore: screeningResult.score,
        totalScore: state.totalScore! + screeningResult.score,
        currentStage: "screening",
      };
      
      // Log to audit
      await this.convex.mutation(api.mutations.addAuditLog, {
        applicantId,
        applicantEmail: state.email!,
        applicantName: state.name!,
        stage: "screening",
        action: "technical_assessment",
        agentName: "ScreenerAgent",
        output: screeningResult.result,
        score: screeningResult.score,
        reasoning: screeningResult.reasoning,
      });
      
      // Update DB
      await this.convex.mutation(api.mutations.updateApplicant, {
        id: applicantId,
        updates: {
          technicalQuestions: screeningResult.result.technicalQuestions,
          technicalFitScore: screeningResult.result.technicalFitScore,
          screeningScore: screeningResult.score,
          totalScore: state.totalScore,
          status: "SCREENING",
          currentStage: "screening",
        },
      });
      
      // 🚨 INSTANT REJECT CHECK
      if (state.totalScore! < 40) {
        await this.handleRejection(
          applicantId,
          state,
          `Failed technical screening (total score: ${state.totalScore}/100)`
        );
        return;
      }
      
      // ============================================
      // STAGE 4: JUDGE AGENT
      // ============================================
      console.log("⚖️ Stage 4: Judge Agent");
      
      const judgeResult = await this.judgeAgent.process(
        state.name!,
        state.totalScore!,
        state.intakeScore!,
        state.researchScore!,
        state.screeningScore!,
        state.technicalAnalysis!,
        state.verificationScores!
      );
      
      state = {
        ...state,
        finalDecision: judgeResult.decision,
        reasoning: judgeResult.reasoning,
        employerSummary: judgeResult.employerSummary,
        currentStage: "judging",
      };
      
      // Log to audit
      await this.convex.mutation(api.mutations.addAuditLog, {
        applicantId,
        applicantEmail: state.email!,
        applicantName: state.name!,
        stage: "judge",
        action: "final_decision",
        agentName: "JudgeAgent",
        output: judgeResult,
        score: state.totalScore,
        reasoning: judgeResult.reasoning,
      });
      
      // Update DB
      await this.convex.mutation(api.mutations.updateApplicant, {
        id: applicantId,
        updates: {
          finalDecision: judgeResult.decision,
          judgeSummary: judgeResult.employerSummary,
          reasoning: judgeResult.reasoning,
          status: "JUDGING",
          currentStage: "judging",
        },
      });
      
      // ============================================
      // DECISION ROUTING
      // ============================================
      
      if (state.finalDecision === "REJECT") {
        await this.handleRejection(
          applicantId,
          state,
          judgeResult.reasoning
        );
      } else if (state.finalDecision === "HUMAN_REVIEW") {
        await this.handleHumanReview(applicantId, state);
      } else if (state.finalDecision === "PROCEED") {
        await this.handleProceed(applicantId, state);
      }
      
    } catch (error: any) {
      console.error("❌ Orchestrator Error:", error);
      
      // Log error
      if (applicantId) {
        await this.convex.mutation(api.mutations.addAuditLog, {
          applicantId,
          applicantEmail: state.email || "unknown",
          applicantName: state.name || "unknown",
          stage: state.currentStage || "unknown",
          action: "error",
          agentName: "Orchestrator",
          output: { error: error.message },
          score: 0,
          reasoning: `Error: ${error.message}`,
        });
      }
      
      throw error;
    }
  }
  
  private async handleRejection(
    applicantId: any,
    state: Partial<RecruitmentStateType>,
    reason: string
  ): Promise<void> {
    console.log(`❌ REJECTED: ${state.name} - ${reason}`);
    
    // Update DB
    await this.convex.mutation(api.mutations.updateApplicant, {
      id: applicantId,
      updates: {
        status: "REJECTED",
        finalDecision: "REJECT",
        reasoning: reason,
      },
    });
    
    // Send rejection email to candidate
    await sendEmail({
      to: state.email!,
      type: EmailType.REJECTION,
      data: {
        name: state.name!,
        reason,
      },
    });
    
    // Notify employer
    await sendEmail({
      to: process.env.EMPLOYER_EMAIL!,
      type: EmailType.REJECTION_NOTICE,
      data: {
        name: state.name!,
        email: state.email!,
        reason,
        totalScore: state.totalScore,
      },
    });
  }
  
  private async handleHumanReview(
    applicantId: any,
    state: Partial<RecruitmentStateType>
  ): Promise<void> {
    console.log(`⏸️ HUMAN REVIEW NEEDED: ${state.name} (Score: ${state.totalScore}/100)`);
    
    // Update DB
    await this.convex.mutation(api.mutations.updateApplicant, {
      id: applicantId,
      updates: {
        status: "REVIEW",
        requiresHumanReview: true,
      },
    });
    
    // Send Slack notification (implement in next section)
    await this.sendSlackReviewRequest(applicantId, state);
    
    // Send email to employer
    await sendEmail({
      to: process.env.EMPLOYER_EMAIL!,
      type: EmailType.HUMAN_REVIEW,
      data: {
        name: state.name!,
        email: state.email!,
        totalScore: state.totalScore,
        summary: state.employerSummary,
        technicalQuestions: state.technicalQuestions,
      },
    });
  }
  
  private async handleProceed(
    applicantId: any,
    state: Partial<RecruitmentStateType>
  ): Promise<void> {
    console.log(`✅ PROCEEDING: ${state.name} (Score: ${state.totalScore}/100)`);
    
    // ============================================
    // STAGE 5: COORDINATOR AGENT
    // ============================================
    console.log("📅 Stage 5: Coordinator Agent - Scheduling Interview");
    
    const schedulingResult = await this.coordinatorAgent.scheduleInterview(
      state.name!,
      state.email!,
      process.env.EMPLOYER_EMAIL!
    );
    
    if (!schedulingResult.success) {
      console.error("Failed to schedule interview:", schedulingResult.error);
      // Fall back to human review
      await this.handleHumanReview(applicantId, state);
      return;
    }
    
    state = {
      ...state,
      interviewTime: schedulingResult.interviewTime,
      meetLink: schedulingResult.meetLink,
      currentStage: "scheduled",
    };
    
    // Update DB
    await this.convex.mutation(api.mutations.updateApplicant, {
      id: applicantId,
      updates: {
        status: "SCHEDULED",
        interviewScheduled: true,
        interviewTime: schedulingResult.interviewTime,
        meetLink: schedulingResult.meetLink,
        calendarEventId: schedulingResult.calendarEventId,
      },
    });
    
    // Send interview invitation to candidate
    await sendEmail({
      to: state.email!,
      type: EmailType.INTERVIEW_INVITATION,
      data: {
        name: state.name!,
        interviewTime: schedulingResult.interviewTime!,
        meetLink: schedulingResult.meetLink!,
      },
    });
    
    // Send interview brief to employer
    await sendEmail({
      to: process.env.EMPLOYER_EMAIL!,
      type: EmailType.INTERVIEW_BRIEF,
      data: {
        name: state.name!,
        email: state.email!,
        interviewTime: schedulingResult.interviewTime!,
        meetLink: schedulingResult.meetLink!,
        summary: state.employerSummary!,
        technicalQuestions: state.technicalQuestions!,
        totalScore: state.totalScore,
      },
    });
    
    console.log(`✅ Interview scheduled for ${state.name} at ${schedulingResult.interviewTime}`);
  }
  
  private async sendEmployerNotification(
    state: Partial<RecruitmentStateType>,
    event: string
  ): Promise<void> {
    if (event === "new_application") {
      await sendEmail({
        to: process.env.EMPLOYER_EMAIL!,
        type: EmailType.NEW_APPLICATION,
        data: {
          name: state.name!,
          email: state.email!,
          phone: state.phone,
          githubUrl: state.githubUrl,
          portfolioUrl: state.portfolioUrl,
          skills: state.skills,
        },
      });
    }
  }
  
  private async sendSlackReviewRequest(
    applicantId: any,
    state: Partial<RecruitmentStateType>
  ): Promise<void> {
    // Implement Slack notification with buttons (next section)
    console.log(`📱 Sending Slack review request for ${state.name}`);
    // Implementation in webhook section
  }
}