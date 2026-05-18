import express from "express";
import bodyParser from "body-parser";
import dotenv from "dotenv";
import { handleEmailWebhook } from "./webhooks/email-webhook";
import { handleSlackInteraction } from "./webhooks/slack-webhook";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "healthy" });
});

// Email webhook endpoint
app.post("/webhook/email", handleEmailWebhook);

// Slack interaction endpoint
app.post("/webhook/slack", handleSlackInteraction);

app.listen(PORT, () => {
  console.log(` AI Recruiter server running on port ${PORT}`);
});