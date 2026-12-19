import { Resend } from "resend";
import { env, isResendConfigured } from "./env";
import { logger } from "./logger";

export { isResendConfigured } from "./env";

const client = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  if (!client || !isResendConfigured()) {
    logger.info(
      { to: opts.to, subject: opts.subject },
      "[email-disabled] would have sent",
    );
    return;
  }
  try {
    await client.emails.send({
      from: env.RESEND_FROM_EMAIL!,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
    });
  } catch (err) {
    logger.error({ err }, "Failed to send email via Resend");
  }
}
