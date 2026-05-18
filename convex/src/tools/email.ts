import nodemailer from "nodemailer";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";

const convex = new ConvexHttpClient(process.env.CONVEX_URL!);

const transporter = nodemailer.createTransporter({
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || "587"),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
  },
});

export enum EmailType {
  NEW_APPLICATION = "new_application",
  REJECTION = "rejection",
  REJECTION_NOTICE = "rejection_notice",
  HUMAN_REVIEW = "human_review",
  INTERVIEW_INVITATION = "interview_invitation",
  INTERVIEW_BRIEF = "interview_brief",
}

interface EmailOptions {
  to: string;
  type: EmailType;
  data: any;
  applicantId?: string;
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  const { to, type, data, applicantId } = options;
  
  const { subject, html } = generateEmailContent(type, data);
  
  try {
    await transporter.sendMail({
      from: `"AI Recruiter" <${process.env.SMTP_USER}>`,
      to,
      subject,
      html,
    });
    
    // Log email
    await convex.mutation(api.mutations.logEmail, {
      applicantId,
      recipient: to,
      subject,
      body: html,
      type,
      success: true,
    });
    
    console.log(`✉️ Email sent to ${to}: ${subject}`);
    return true;
  } catch (error: any) {
    console.error("Email send error:", error);
    
    await convex.mutation(api.mutations.logEmail, {
      applicantId,
      recipient: to,
      subject,
      body: html,
      type,
      success: false,
      error: error.message,
    });
    
    return false;
  }
}

function generateEmailContent(type: EmailType, data: any): { subject: string; html: string } {
  switch (type) {
    case EmailType.NEW_APPLICATION:
      return {
        subject: `🆕 New Application: ${data.name}`,
        html: `
          <h2>New Job Application Received</h2>
          <p>A new application is being processed:</p>
          <ul>
            <li><strong>Name:</strong> ${data.name}</li>
            <li><strong>Email:</strong> ${data.email}</li>
            <li><strong>Phone:</strong> ${data.phone || "N/A"}</li>
            <li><strong>GitHub:</strong> ${data.githubUrl || "Not provided"}</li>
            <li><strong>Portfolio:</strong> ${data.portfolioUrl || "Not provided"}</li>
            <li><strong>Skills:</strong> ${data.skills?.join(", ") || "None listed"}</li>
          </ul>
          <p>The AI screening process is now underway. You'll receive updates as the candidate progresses.</p>
        `,
      };
      
    case EmailType.REJECTION:
      return {
        subject: `Application Update`,
        html: `
          <h2>Dear ${data.name},</h2>
          <p>Thank you for your interest in our position.</p>
          <p>After careful review of your application, we've decided not to move forward at this time.</p>
          <p><strong>Reason:</strong> ${data.reason}</p>
          <p>We appreciate the time you took to apply and wish you the best in your job search.</p>
          <p>Best regards,<br>Recruitment Team</p>
        `,
      };
      
    case EmailType.REJECTION_NOTICE:
      return {
        subject: `❌ Application Rejected: ${data.name}`,
        html: `
          <h2>Application Rejected</h2>
          <p><strong>Candidate:</strong> ${data.name} (${data.email})</p>
          <p><strong>Score:</strong> ${data.totalScore}/100</p>
          <p><strong>Reason:</strong> ${data.reason}</p>
          <p>The candidate has been notified of the decision.</p>
        `,
      };
      
    case EmailType.HUMAN_REVIEW:
      return {
        subject: `⏸️ Review Needed: ${data.name} (Score: ${data.totalScore}/100)`,
        html: `
          <h2>Candidate Requires Manual Review</h2>
          <p><strong>Name:</strong> ${data.name}</p>
          <p><strong>Email:</strong> ${data.email}</p>
          <p><strong>Score:</strong> ${data.totalScore}/100 (Borderline)</p>
          
          <h3>Summary</h3>
          <p>${data.summary}</p>
          
          <h3>Technical Questions Prepared</h3>
          <ol>
            ${data.technicalQuestions?.map((q: string) => `<li>${q}</li>`).join("")}
          </ol>
          
          <p>Please review and make a decision via Slack or contact the candidate directly.</p>
        `,
      };
      
    case EmailType.INTERVIEW_INVITATION:
      return {
        subject: `🎉 Interview Invitation`,
        html: `
          <h2>Dear ${data.name},</h2>
          <p>Congratulations! We'd like to invite you for an interview.</p>
          
          <div style="background: #f0f0f0; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p><strong>📅 Interview Time:</strong> ${new Date(data.interviewTime).toLocaleString()}</p>
            <p><strong>🔗 Google Meet Link:</strong> <a href="${data.meetLink}">${data.meetLink}</a></p>
          </div>
          
          <p>The interview will last approximately 30 minutes. Please ensure you have a stable internet connection.</p>
          
          <p>We look forward to speaking with you!</p>
          
          <p>Best regards,<br>Recruitment Team</p>
        `,
      };
      
    case EmailType.INTERVIEW_BRIEF:
      return {
        subject: `📅 Interview Scheduled: ${data.name}`,
        html: `
          <h2>Interview Scheduled</h2>
          
          <p><strong>Candidate:</strong> ${data.name} (${data.email})</p>
          <p><strong>Score:</strong> ${data.totalScore}/100</p>
          <p><strong>Time:</strong> ${new Date(data.interviewTime).toLocaleString()}</p>
          <p><strong>Meet Link:</strong> <a href="${data.meetLink}">${data.meetLink}</a></p>
          
          <h3>Candidate Summary</h3>
          <p>${data.summary}</p>
          
          <h3>Suggested Technical Questions</h3>
          <ol>
            ${data.technicalQuestions?.map((q: string) => `<li>${q}</li>`).join("")}
          </ol>
          
          <p>A calendar event has been added to your calendar.</p>
        `,
      };
      
    default:
      return {
        subject: "Notification",
        html: "<p>You have a new notification.</p>",
      };
  }
}