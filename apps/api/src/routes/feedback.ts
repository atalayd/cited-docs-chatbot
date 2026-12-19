import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, chatMessagesTable } from "@workspace/db";
import { SubmitMessageFeedbackParams, SubmitMessageFeedbackBody } from "@workspace/api-zod";
import { rateLimit } from "../middlewares/rateLimit";

/**
 * Public, anonymous endpoint that records reader feedback (thumbs up/down)
 * on a bot answer. The reader's session id (issued by the original chat
 * reply) must match the message's session id, which prevents drive-by
 * voting on arbitrary bots without forcing readers to authenticate.
 */
const router: IRouter = Router();

// 60 votes/hour/IP. Higher than the chat cap because thumbs-feedback is a
// single click and a reader catching up on a long thread might rate ~10
// answers in a row legitimately. We don't bump the per-bot abuse counter
// here — feedback abuse is far less interesting than chat-flood abuse, and
// the messageId path doesn't tell us which bot to bump without an extra DB
// round trip on every blocked request.
const feedbackRateLimit = rateLimit({
  bucket: "public-feedback",
  limit: 60,
  windowMs: 60 * 60 * 1000,
  message:
    "You're voting too quickly. Please wait a few minutes before trying again.",
});

router.post(
  "/public/messages/:messageId/feedback",
  feedbackRateLimit,
  async (req, res): Promise<void> => {
    const params = SubmitMessageFeedbackParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = SubmitMessageFeedbackBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const [msg] = await db
      .select()
      .from(chatMessagesTable)
      .where(eq(chatMessagesTable.id, params.data.messageId));

    if (!msg) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    if (msg.role !== "assistant") {
      res.status(400).json({ error: "Feedback is only valid on bot answers" });
      return;
    }
    if (!msg.sessionId || msg.sessionId !== parsed.data.sessionId) {
      // Stops random clients from rating arbitrary bot answers.
      res.status(403).json({ error: "Session id does not match" });
      return;
    }

    await db
      .update(chatMessagesTable)
      .set({ feedback: parsed.data.value ?? null })
      .where(
        and(
          eq(chatMessagesTable.id, params.data.messageId),
          eq(chatMessagesTable.sessionId, parsed.data.sessionId),
        ),
      );

    res.json({ ok: true });
  },
);

export default router;
