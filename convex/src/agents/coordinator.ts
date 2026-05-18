import { ChatGroq } from "@langchain/groq";
import { google } from "googleapis";
import { z } from "zod";
import { StructuredOutputParser } from "langchain/output_parsers";

const schedulingSchema = z.object({
  success: z.boolean(),
  interviewTime: z.string().optional(),
  meetLink: z.string().optional(),
  calendarEventId: z.string().optional(),
  error: z.string().optional(),
});

export class CoordinatorAgent {
  private calendar: any;
  private llm: ChatGroq;
  
  constructor() {
    this.llm = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      modelName: "llama-3.1-70b-versatile",
      temperature: 0,
    });
    
    // Initialize Google Calendar
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CALENDAR_CLIENT_ID,
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
      process.env.GOOGLE_CALENDAR_REDIRECT_URI
    );
    
    oauth2Client.setCredentials({
      refresh_token: process.env.GOOGLE_CALENDAR_REFRESH_TOKEN,
    });
    
    this.calendar = google.calendar({ version: "v3", auth: oauth2Client });
  }
  
  async scheduleInterview(
    candidateName: string,
    candidateEmail: string,
    employerEmail: string
  ): Promise<z.infer<typeof schedulingSchema>> {
    try {
      // Find free slots in the next 7 days (3-10 days from now)
      const now = new Date();
      const minDate = new Date(now);
      minDate.setDate(minDate.getDate() + 3); // At least 3 days buffer
      
      const maxDate = new Date(now);
      maxDate.setDate(maxDate.getDate() + 10); // Within 10 days
      
      // Get employer's calendar events
      const response = await this.calendar.events.list({
        calendarId: employerEmail,
        timeMin: minDate.toISOString(),
        timeMax: maxDate.toISOString(),
        singleEvents: true,
        orderBy: "startTime",
      });
      
      const events = response.data.items || [];
      
      // Find a free 30-minute slot (9am-5pm, Mon-Fri)
      const freeSlot = this.findFreeSlot(events, minDate, maxDate);
      
      if (!freeSlot) {
        return {
          success: false,
          error: "No available slots found in the next 7 days",
        };
      }
      
      // Create calendar event with Google Meet
      const event = {
        summary: `Interview: ${candidateName}`,
        description: `Technical interview with ${candidateName}\nCandidate Email: ${candidateEmail}`,
        start: {
          dateTime: freeSlot.toISOString(),
          timeZone: "America/New_York", // Adjust as needed
        },
        end: {
          dateTime: new Date(freeSlot.getTime() + 30 * 60000).toISOString(), // 30 minutes
          timeZone: "America/New_York",
        },
        attendees: [
          { email: employerEmail },
          { email: candidateEmail },
        ],
        conferenceData: {
          createRequest: {
            requestId: `interview-${Date.now()}`,
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
        reminders: {
          useDefault: false,
          overrides: [
            { method: "email", minutes: 24 * 60 }, // 1 day before
            { method: "popup", minutes: 30 }, // 30 minutes before
          ],
        },
      };
      
      const createdEvent = await this.calendar.events.insert({
        calendarId: employerEmail,
        conferenceDataVersion: 1,
        resource: event,
      });
      
      return {
        success: true,
        interviewTime: freeSlot.toISOString(),
        meetLink: createdEvent.data.hangoutLink,
        calendarEventId: createdEvent.data.id,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }
  
  private findFreeSlot(
    events: any[],
    minDate: Date,
    maxDate: Date
  ): Date | null {
    // Generate all possible 30-minute slots (9am-5pm, Mon-Fri)
    const slots: Date[] = [];
    
    for (let d = new Date(minDate); d <= maxDate; d.setDate(d.getDate() + 1)) {
      const day = d.getDay();
      
      // Skip weekends
      if (day === 0 || day === 6) continue;
      
      // Generate slots from 9am to 4:30pm (last slot starts at 4:30pm, ends at 5pm)
      for (let hour = 9; hour < 17; hour++) {
        for (let minute = 0; minute < 60; minute += 30) {
          const slot = new Date(d);
          slot.setHours(hour, minute, 0, 0);
          
          if (slot >= minDate && slot <= maxDate) {
            slots.push(new Date(slot));
          }
        }
      }
    }
    
    // Find first slot that doesn't conflict with existing events
    for (const slot of slots) {
      const slotEnd = new Date(slot.getTime() + 30 * 60000);
      
      const hasConflict = events.some((event) => {
        const eventStart = new Date(event.start.dateTime || event.start.date);
        const eventEnd = new Date(event.end.dateTime || event.end.date);
        
        return (
          (slot >= eventStart && slot < eventEnd) ||
          (slotEnd > eventStart && slotEnd <= eventEnd) ||
          (slot <= eventStart && slotEnd >= eventEnd)
        );
      });
      
      if (!hasConflict) {
        return slot;
      }
    }
    
    return null;
  }
}