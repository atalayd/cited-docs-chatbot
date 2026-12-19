import { Router, type IRouter } from "express";
import { ensureDemoBot } from "../lib/demoBot";

const router: IRouter = Router();

/**
 * Public endpoint: returns the landing-page demo bot's publicId and chat
 * styling. Lazily seeds the bot on first call. Failures are surfaced as 503
 * so the frontend can fall back to the static hero mock.
 */
router.get("/public/demo-bot", async (req, res): Promise<void> => {
  try {
    const bot = await ensureDemoBot();
    res.json(bot);
  } catch (err) {
    req.log.error({ err }, "Failed to ensure demo bot");
    res.status(503).json({ error: "Demo bot is not available right now." });
  }
});

export default router;
