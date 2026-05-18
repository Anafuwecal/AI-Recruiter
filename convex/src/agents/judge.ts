import { ChatGroq } from "@langchain/groq";
import { PromptTemplate } from "@langchain/core/prompts";
import { z } from "zod";
import { StructuredOutputParser } from "langchain/output_parsers";

const judgeSchema = z.object({
  decision: z.enum(["PROCEED", "REJECT", "HUMAN_REVIEW"])
    .describe("Final decision based on all evidence"),
  reasoning: z.string()
    .describe("Chain-of-thought reasoning for the decision"),
  employerSummary: z.string()
    .describe("4-5 sentence summary for the employer"),
  keyPoints: z.array(z.string())
    .describe("3-5 key points about the candidate"),
});

export class JudgeAgent {
  private llm: ChatGroq;
  private parser: StructuredOutputParser<z.infer<typeof judgeSchema>>;
  
  constructor() {
    this.llm = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      modelName: "llama-3.1-70b-versatile",
      temperature: 0.2, // Low temperature for consistent decisions
    });
    
    this.parser = StructuredOutputParser.fromZodSchema(judgeSchema);
  }
  
  async process(
    candidateName: string,
    totalScore: number,
    intakeScore: number,
    researchScore: number,
    screeningScore: number,
    technicalAnalysis: string,
    verificationResults: any
  ): Promise<z.infer<typeof judgeSchema>> {
    const formatInstructions = this.parser.getFormatInstructions();
    
    const prompt = PromptTemplate.fromTemplate(`
You are the final decision-maker in a recruitment process. Review all evidence and make a final decision.

SCORING BREAKDOWN:
- Total Score: {totalScore}/100
- Intake Score: {intakeScore}/30 (GitHub, Portfolio, Cover Letter)
- Research Score: {researchScore}/40 (Verification, Activity, Skill Match)
- Screening Score: {screeningScore}/30 (Technical Fit)

DECISION RULES:
- ≥70 points: PROCEED (Auto-schedule interview)
- 40-69 points: HUMAN_REVIEW (Borderline case)
- <40 points: REJECT (Auto-reject)

CANDIDATE: {candidateName}

TECHNICAL ANALYSIS:
{technicalAnalysis}

VERIFICATION STATUS:
- Resume Fluff Detected: {resumeFluff}
- Portfolio Verified: {portfolioVerified}

YOUR TASK:
1. Apply the scoring rules strictly
2. Provide chain-of-thought reasoning explaining:
   - Why the score is what it is
   - What factors contributed most
   - Any red flags or exceptional strengths
3. Generate a professional 4-5 sentence summary for the employer
4. List 3-5 key points about the candidate

{formatInstructions}

Return ONLY valid JSON.
`);
    
    const input = await prompt.format({
      candidateName,
      totalScore,
      intakeScore,
      researchScore,
      screeningScore,
      technicalAnalysis,
      resumeFluff: verificationResults.resumeFluffDetected ? "Yes" : "No",
      portfolioVerified: verificationResults.portfolioVerified ? "Yes" : "No",
      formatInstructions,
    });
    
    const response = await this.llm.invoke(input);
    const result = await this.parser.parse(response.content as string);
    
    // Enforce decision rules
    if (totalScore >= 70 && result.decision !== "PROCEED") {
      result.decision = "PROCEED";
      result.reasoning += "\n[Overridden to PROCEED due to score ≥70]";
    } else if (totalScore < 40 && result.decision !== "REJECT") {
      result.decision = "REJECT";
      result.reasoning += "\n[Overridden to REJECT due to score <40]";
    } else if (totalScore >= 40 && totalScore < 70 && result.decision === "PROCEED") {
      result.decision = "HUMAN_REVIEW";
      result.reasoning += "\n[Overridden to HUMAN_REVIEW due to borderline score]";
    }
    
    return result;
  }
}