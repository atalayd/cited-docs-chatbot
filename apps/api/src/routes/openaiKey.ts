/**
 * In-app "Connect OpenAI" setup flow.
 *
 * The API server boots in mock mode when OPENAI_API_KEY is missing. Rather
 * than forcing operators to edit env files and restart, this
 * route accepts a key from an authenticated user, validates it against
 * OpenAI's API, and writes it into the runtime env so subsequent
 * embeddings/chat calls go to the real OpenAI backend without a server
 * restart. The OpenAI client is lazily reconstructed via
 * `onOpenAIKeyChange()` so the swap is instant.
 *
 * The endpoint refuses to overwrite an already-configured key (returns 409)
 * so a logged-in user cannot hijack a server that already has a real key
 * baked into its environment.
 */

import { Router, type IRouter } from "express";
import { ConnectOpenAIKeyBody } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";
import { isMockMode, isOpenAIConfigured, setOpenAIKey } from "../lib/env";
import { validateOpenAIKey } from "../lib/openai";
import { reembedAllDocuments } from "../lib/ingestion";

const router: IRouter = Router();

router.post("/me/openai-key", requireAuth, async (req, res): Promise<void> => {
  if (isOpenAIConfigured()) {
    res.status(409).json({
      error:
        "An OPENAI_API_KEY is already configured on this server. Update or remove it from the environment to change keys.",
    });
    return;
  }

  const parsed = ConnectOpenAIKeyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request body",
      issues: parsed.error.issues,
    });
    return;
  }

  const validation = await validateOpenAIKey(parsed.data.key);
  if (!validation.ok) {
    res.status(400).json({ error: validation.reason });
    return;
  }

  setOpenAIKey(parsed.data.key);
  req.log.info(
    { userId: req.appUser?.id },
    "OPENAI_API_KEY supplied via in-app connect flow",
  );
  // Existing chunks were embedded offline; bring them into OpenAI's space.
  void reembedAllDocuments(req.log);

  res.json({ ok: true, mockMode: isMockMode() });
});

export default router;
