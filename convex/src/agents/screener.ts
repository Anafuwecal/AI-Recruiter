import { ChatGroq } from "@langchain/groq";
import { PromptTemplate } from "@langchain/core/prompts";
import { z } from "zod";
import { StructuredOutputParser } from "langchain/output_parsers";

const screeningSchema = z.object({
  technicalFitScore: z.number().min(0).max(100)
    .describe("Overall technical fit score (0-100)"),
  technicalQuestions: z.array(z.string()).length(5)
    .describe("Exactly 5 targeted technical interview questions"),
  analysis: z.string()
    .describe("Detailed technical depth analysis"),
  strengths: z.array(z.string())
    .describe("Key technical strengths identified"),
  concerns: z.array(z.string())
    .describe("Technical concerns or gaps identified"),
});

export class ScreenerAgent {
  private llm: ChatGroq;
  private parser: StructuredOutputParser<z.infer<typeof screeningSchema>>;
  
  constructor() {
    this.llm = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      modelName: "llama-3.1-70b-versatile",
      temperature: 0.3,
    });
    
    this.parser = StructuredOutputParser.fromZodSchema(screeningSchema);
  }
  
  async process(
    parsedData: any,
    githubData: any,
    verificationResults: any,
    jobRequirements: string = "Full-stack developer with React and Node.js experience"
  ): Promise<{
    result: z.infer<typeof screeningSchema>;
    score: number;
    reasoning: string;
  }> {
    const formatInstructions = this.parser.getFormatInstructions();
    
    const prompt = PromptTemplate.fromTemplate(`
You are a senior technical interviewer evaluating a candidate's technical depth.

JOB REQUIREMENTS:
{jobRequirements}

CANDIDATE INFORMATION:
Name: {name}
Claimed Skills: {skills}
Experience: {experience}
Education: {education}

VERIFIED GITHUB DATA:
{githubData}

VERIFICATION STATUS:
- Resume Fluff Detected: {resumeFluff}
- Portfolio Verified: {portfolioVerified}

YOUR TASK:
1. Evaluate the candidate's ACTUAL technical depth based on VERIFIED data, not just claims
2. Assign a technical fit score (0-100):
   - 80-100: Exceptional match with strong evidence
   - 60-79: Good match with solid verification
   - 40-59: Moderate match with some concerns
   - 20-39: Weak match with significant gaps
   - 0-19: Poor match or unverified claims

3. Generate EXACTLY 5 targeted technical questions that:
   - Test depth in their claimed strongest areas
   - Probe any discrepancies between claims and verified data
   - Are specific to their experience level
   - Cannot be answered with surface-level knowledge

4. Provide detailed analysis of their technical strengths and concerns

{formatInstructions}

Return ONLY valid JSON.
`);
    
    const input = await prompt.format({
      jobRequirements,
      name: parsedData.name,
      skills: parsedData.skills?.join(", ") || "None listed",
      experience: parsedData.experience || "Not provided",
      education: parsedData.education || "Not provided",
      githubData: githubData ? JSON.stringify(githubData, null, 2) : "No GitHub data",
      resumeFluff: verificationResults.resumeFluffDetected ? "Yes" : "No",
      portfolioVerified: verificationResults.portfolioVerified ? "Yes" : "No",
      formatInstructions,
    });
    
    const response = await this.llm.invoke(input);
    const result = await this.parser.parse(response.content as string);
    
    // Convert 0-100 score to max 30 points for overall scoring
    const score = Math.round((result.technicalFitScore / 100) * 30);
    
    const reasoning = `Technical Fit: ${result.technicalFitScore}/100 (${score}/30 points)\n` +
      `Strengths: ${result.strengths.join(", ")}\n` +
      `Concerns: ${result.concerns.join(", ")}`;
    
    return {
      result,
      score,
      reasoning,
    };
  }
}