import { ChatGroq } from "@langchain/groq";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import axios from "axios";

// GitHub Tool
const createGitHubTool = () => {
  return new DynamicStructuredTool({
    name: "github_lookup",
    description: "Fetches GitHub profile data and repository information to verify candidate claims",
    schema: z.object({
      username: z.string().describe("GitHub username extracted from URL"),
    }),
    func: async ({ username }) => {
      try {
        const headers = process.env.GITHUB_TOKEN
          ? { Authorization: `token ${process.env.GITHUB_TOKEN}` }
          : {};
        
        // Get user profile
        const userResponse = await axios.get(
          `https://api.github.com/users/${username}`,
          { headers }
        );
        
        const user = userResponse.data;
        
        // Get repositories
        const reposResponse = await axios.get(
          `https://api.github.com/users/${username}/repos?sort=updated&per_page=10`,
          { headers }
        );
        
        const repos = reposResponse.data;
        
        // Extract languages from repos
        const languages = new Set<string>();
        for (const repo of repos.slice(0, 5)) {
          if (repo.language) languages.add(repo.language);
        }
        
        // Check activity (last commit dates)
        const recentActivity = repos.filter((repo: any) => {
          const lastUpdate = new Date(repo.updated_at);
          const sixMonthsAgo = new Date();
          sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
          return lastUpdate > sixMonthsAgo;
        });
        
        return JSON.stringify({
          username: user.login,
          name: user.name,
          bio: user.bio,
          followers: user.followers,
          following: user.following,
          publicRepos: user.public_repos,
          createdAt: user.created_at,
          languages: Array.from(languages),
          topRepos: repos.slice(0, 5).map((r: any) => ({
            name: r.name,
            description: r.description,
            language: r.language,
            stars: r.stargazers_count,
            forks: r.forks_count,
            lastUpdated: r.updated_at,
          })),
          recentActivityCount: recentActivity.length,
          isActive: recentActivity.length > 0,
        });
      } catch (error: any) {
        return JSON.stringify({ error: error.message });
      }
    },
  });
};

// Google Search Tool
const createGoogleSearchTool = () => {
  return new DynamicStructuredTool({
    name: "google_search",
    description: "Search Google to verify professional presence and portfolio authenticity",
    schema: z.object({
      query: z.string().describe("Search query"),
    }),
    func: async ({ query }) => {
      try {
        const response = await axios.get(
          `https://www.googleapis.com/customsearch/v1`,
          {
            params: {
              key: process.env.GOOGLE_API_KEY,
              cx: process.env.GOOGLE_SEARCH_CX,
              q: query,
              num: 5,
            },
          }
        );
        
        const results = response.data.items?.map((item: any) => ({
          title: item.title,
          link: item.link,
          snippet: item.snippet,
        })) || [];
        
        return JSON.stringify(results);
      } catch (error: any) {
        return JSON.stringify({ error: error.message });
      }
    },
  });
};

export class ResearcherAgent {
  private llm: ChatGroq;
  private tools: any[];
  
  constructor() {
    this.llm = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      modelName: "llama-3.1-70b-versatile",
      temperature: 0.2,
    });
    
    this.tools = [createGitHubTool(), createGoogleSearchTool()];
  }
  
  async process(parsedData: any): Promise<{
    githubData: any;
    verificationResults: any;
    score: number;
    reasoning: string;
  }> {
    let githubData: any = null;
    let portfolioVerified = false;
    let resumeFluff = false;
    let score = 0;
    const reasoning: string[] = [];
    
    // Research GitHub if provided
    if (parsedData.githubUrl) {
      const username = parsedData.githubUrl.split("/").pop();
      const githubTool = this.tools[0];
      
      try {
        const result = await githubTool.func({ username });
        githubData = JSON.parse(result);
        
        if (!githubData.error) {
          // Verify GitHub activity (15 points)
          if (githubData.isActive && githubData.recentActivityCount >= 3) {
            score += 15;
            reasoning.push(`✓ Active GitHub (${githubData.recentActivityCount} recent repos) (+15)`);
          } else if (githubData.recentActivityCount > 0) {
            score += 8;
            reasoning.push(`⚠ Limited GitHub activity (${githubData.recentActivityCount} repos) (+8)`);
          } else {
            score += 0;
            reasoning.push("✗ No recent GitHub activity (0)");
          }
          
          // Check skill alignment (15 points)
          const claimedSkills = parsedData.skills.map((s: string) => s.toLowerCase());
          const githubLanguages = githubData.languages.map((l: string) => l.toLowerCase());
          
          const matchedSkills = claimedSkills.filter((skill: string) =>
            githubLanguages.some((lang: string) => 
              lang.includes(skill) || skill.includes(lang)
            )
          );
          
          const matchRate = matchedSkills.length / Math.max(claimedSkills.length, 1);
          
          if (matchRate >= 0.7) {
            score += 15;
            reasoning.push(`✓ High skill match (${Math.round(matchRate * 100)}%) (+15)`);
          } else if (matchRate >= 0.4) {
            score += 8;
            reasoning.push(`⚠ Moderate skill match (${Math.round(matchRate * 100)}%) (+8)`);
            resumeFluff = true;
          } else {
            score += 0;
            reasoning.push(`✗ Low skill match (${Math.round(matchRate * 100)}%) (0)`);
            resumeFluff = true;
          }
        }
      } catch (error) {
        reasoning.push("✗ GitHub verification failed (0)");
      }
    } else {
      reasoning.push("✗ No GitHub to verify (0)");
    }
    
    // Verify portfolio if provided (10 points)
    if (parsedData.portfolioUrl) {
      const searchTool = this.tools[1];
      
      try {
        const searchQuery = `${parsedData.name} ${parsedData.portfolioUrl}`;
        const result = await searchTool.func({ query: searchQuery });
        const searchResults = JSON.parse(result);
        
        if (searchResults.length > 0 && !searchResults.error) {
          const portfolioFound = searchResults.some((r: any) =>
            r.link.includes(parsedData.portfolioUrl)
          );
          
          if (portfolioFound) {
            score += 10;
            portfolioVerified = true;
            reasoning.push("✓ Portfolio verified via Google (+10)");
          } else {
            score += 5;
            reasoning.push("⚠ Portfolio exists but not indexed well (+5)");
          }
        }
      } catch (error) {
        reasoning.push("⚠ Portfolio verification inconclusive (+5)");
        score += 5;
      }
    } else {
      reasoning.push("✗ No portfolio to verify (0)");
    }
    
    return {
      githubData,
      verificationResults: {
        portfolioVerified,
        resumeFluffDetected: resumeFluff,
      },
      score,
      reasoning: reasoning.join("\n"),
    };
  }
}