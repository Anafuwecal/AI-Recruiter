import { Request, Response } from "express";
import { WebClient } from "@slack/web-api";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

const slack = new WebClient(process.env.SLACK_BOT_TOKEN);
const convex = new ConvexHttpClient(process.env.CONVEX_URL!);

export async function sendSlackReview(applicantId: string, applicantData: any) {
  try {
    const result = await slack.chat.postMessage({
      channel: process.env.SLACK_CHANNEL_ID!,
      text: `New candidate requires review: ${applicantData.name}`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "🔔 Candidate Review Required",
          },
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Name:*\n${applicantData.name}`,
            },
            {
              type: "mrkdwn",
              text: `*Email:*\n${applicantData.email}`,
            },
            {
              type: "mrkdwn",
              text: `*Score:*\n${applicantData.totalScore}/100`,
            },
            {
              type: "mrkdwn",
              text: `*Decision:*\nHUMAN_REVIEW`,
            },
          ],
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Summary:*\n${applicantData.summary}`,
          },
        },
        {
          type: "actions",
          block_id: `review_${applicantId}`,
          elements: [
            {
              type: "button",
              text: {
                type: "plain_text",
                text: "✅ Approve",
              },
              style: "primary",
              value: "approve",
              action_id: "approve_candidate",
            },
            {
              type: "button",
              text: {
                type: "plain_text",
                text: "❌ Reject",
              },
              style: "danger",
              value: "reject",
              action_id: "reject_candidate",
            },
          ],
        },
      ],
    });
    
    // Store message timestamp for future updates
    await convex.mutation(api.mutations.updateApplicant, {
      id: applicantId,
      updates: {
        slackMessageTs: result.ts,
      },
    });
    
    console.log("Slack message sent:", result.ts);
  } catch (error) {
    console.error("Error sending Slack message:", error);
  }
}

export async function handleSlackInteraction(req: Request, res: Response) {
  try {
    const payload = JSON.parse(req.body.payload);
    
    // Acknowledge immediately
    res.status(200).send();
    
    const action = payload.actions[0];
    const applicantId = payload.actions[0].block_id.replace("review_", "");
    const decision = action.action_id === "approve_candidate" ? "APPROVE" : "REJECT";
    
    // Update decision in database
    await convex.mutation(api.mutations.updateHumanReview, {
      id: applicantId,
      decision,
    });
    
    // Update Slack message
    await slack.chat.update({
      channel: payload.channel.id,
      ts: payload.message.ts,
      text: `Decision made: ${decision}`,
      blocks: [
        ...payload.message.blocks.slice(0, -1), // Remove buttons
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Decision:* ${decision} by ${payload.user.name}`,
          },
        },
      ],
    });
    
    // Continue workflow if approved
    if (decision === "APPROVE") {
      const orchestrator = new Orchestrator();
      const applicant = await convex.query(api.queries.getApplicant, { id: applicantId });
      
      // Trigger coordinator to schedule interview
      await orchestrator.handleProceed(applicantId, applicant);
    }
  } catch (error) {
    console.error("Slack interaction error:", error);
  }
}