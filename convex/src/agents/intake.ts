import { ChatGroq } from "@langchain/groq";
import { z } from "zod";
import { StructuredOutputParser } from "langchain/output_parsers";
import { PromptTemplate } from "@langchain/core/prompts";

// Define the expected output schema
const intakeSchema = z.object({
  name: z.string().describe("Full name of the applicant"),
  email: z.string().email().describe("Email address"),
  phone: z.string().optional().describe("Phone number if provided"),
  githubUrl: z.string().url().optional().describe("GitHub profile URL"),
  portfolioUrl: z.string().url().optional().describe("Portfolio website URL"),
  skills: z.array(z.string()).describe("List of technical skills mentioned"),
  experience: z.string().optional().describe("Summary of work experience"),
  education: z.string().optional().describe("Educational background"),
  coverLetter: z.string().optional().describe("Cover letter content"),
  hasGithub: z.boolean().describe("Whether GitHub URL was provided"),
  hasPortfolio: z.boolean().describe("Whether portfolio URL was provided"),
  coverLetterQuality: z.enum(["excellent", "good", "average", "poor", "none"])
    .describe("Quality assessment of cover letter"),
});

export class IntakeAgent {
  private llm: ChatGroq;
  private parser: StructuredOutputParser<z.infer<typeof intakeSchema>>;
  
  constructor() {
    this.llm = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      modelName: "llama-3.1-70b-versatile", // Free tier
      temperature: 0.1, // Low temperature for consistent parsing
    });
    
    this.parser = StructuredOutputParser.fromZodSchema(intakeSchema);
  }
  
  async process(rawEmail: string): Promise<{
    data: z.infer<typeof intakeSchema>;
    score: number;
    reasoning: string;
  }> {
    const formatInstructions = this.parser.getFormatInstructions();
    
    const prompt = PromptTemplate.fromTemplate(`
You are an expert HR intake specialist. Parse the following job application email and extract all relevant information.

INSTRUCTIONS:
1. Extract all personal information (name, email, phone)
2. Find and validate URLs for GitHub and portfolio (must be actual URLs)
3. Extract ALL technical skills mentioned (programming languages, frameworks, tools)
4. Summarize work experience if provided
5. Summarize education if provided
6. Extract cover letter content if present
7. Assess cover letter quality based on:
   - Personalization and relevance
   - Clarity and professionalism
   - Demonstrated interest in the role
   - Grammar and writing quality

RAW EMAIL:
{rawEmail}

{formatInstructions}

Return ONLY valid JSON, no additional text.
`);
    
    const input = await prompt.format({
      rawEmail,
      formatInstructions,
    });
    
    const response = await this.llm.invoke(input);
    const parsed = await this.parser.parse(response.content as string);
    
    // Calculate intake score (max 30 points)
    let score = 0;
    let reasoning: string[] = [];
    
    // GitHub presence (10 points)
    if (parsed.hasGithub && parsed.githubUrl) {
      score += 10;
      reasoning.push("✓ GitHub URL provided (+10)");
    } else {
      reasoning.push("✗ No GitHub URL (0)");
    }
    
    // Portfolio presence (10 points)
    if (parsed.hasPortfolio && parsed.portfolioUrl) {
      score += 10;
      reasoning.push("✓ Portfolio URL provided (+10)");
    } else {
      reasoning.push("✗ No Portfolio URL (0)");
    }
    
    // Cover letter quality (10 points)
    const coverLetterScores = {
      excellent: 10,
      good: 7,
      average: 5,
      poor: 2,
      none: 0,
    };
    const coverScore = coverLetterScores[parsed.coverLetterQuality];
    score += coverScore;
    reasoning.push(`Cover letter quality: ${parsed.coverLetterQuality} (+${coverScore})`);
    
    return {
      data: parsed,
      score,
      reasoning: reasoning.join("\n"),
    };
  }
}