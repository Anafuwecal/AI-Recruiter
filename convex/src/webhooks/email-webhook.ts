import { Request, Response } from "express";
import { Orchestrator } from "../orchestrator/supervisor";

export async function handleEmailWebhook(req: Request, res: Response) {
  try {
    // Immediately respond 200 to prevent retries
    res.status(200).json({ received: true });
    
    // Process asynchronously
    processEmailAsync(req.body).catch((error) => {
      console.error("Email processing error:", error);
    });
  } catch (error) {
    console.error("Webhook error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
}

async function processEmailAsync(emailData: any) {
  console.log("📧 Received email webhook:", emailData);
  
  // Extract email content (format depends on your webhook provider)
  // This example assumes Deliverhook format
  const rawEmail = emailData.text || emailData.html || emailData.body;
  const fromEmail = emailData.from?.address || emailData.from;
  
  if (!rawEmail || !fromEmail) {
    console.error("Invalid email data");
    return;
  }
  
  // Initialize orchestrator and process
  const orchestrator = new Orchestrator();
  await orchestrator.processApplication(rawEmail, fromEmail);
}