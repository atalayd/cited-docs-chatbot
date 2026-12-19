import { eq, sql, and, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  db,
  usersTable,
  knowledgeBasesTable,
  documentsTable,
  documentChunksTable,
} from "@workspace/db";
import { chunkText } from "./chunking";
import { embedTexts } from "./openai";
import { logger } from "./logger";

// Stable 32-bit key for pg_advisory_xact_lock, so concurrent processes
// seeding the landing-page bot wait for each other.
const DEMO_SEED_LOCK_KEY = 0x44_45_4d_4f; // "DEMO" as ASCII bytes

const DEMO_USER_ID = "system_demo_bot";
const DEMO_USER_EMAIL = "live-demo@example.com";
const DEMO_PUBLIC_ID = "cited-docs-live-demo";

const DEMO_KB_NAME = "Cited Docs Chatbot live demo";
const DEMO_WELCOME =
  "Hi, I answer questions about this app from its own six help pages. Ask how it works, what the plans include or how citations work.";
const DEMO_ACCENT = "#14b8a6";

const DEMO_DOCS: Array<{ title: string; content: string }> = [
  {
    title: "What Cited Docs Chatbot is",
    content: `Cited Docs Chatbot turns handbooks, FAQs, product docs, transcripts, PDFs and public web pages into a chatbot you can share. You add your content once. The app splits it into chunks, turns each chunk into an embedding (a list of numbers that captures what the text is about) with OpenAI's text-embedding-3-small, and stores them in Postgres with pgvector. When someone asks a question, it finds the closest chunks and gives them to GPT-4o-mini, which writes the answer and cites the chunks it used.

Without an OpenAI key the app runs in demo mode. Search then matches shared keywords, and the answer is made of sentences quoted from the closest chunks.

The bot only knows what you give it. When nothing in your documents matches the question well enough, it says so instead of guessing. Every answer lists the passages it came from so readers can check the claim themselves.`,
  },
  {
    title: "How ingestion works",
    content: `You can add knowledge in three ways: paste text, upload a .txt or .pdf file up to 10 MB, or give a URL and the app reads that one page. Links on the page are not followed. Each document is split into chunks of about 1,000 characters that overlap by 150 characters, and every chunk is embedded on its own.

Free plans get 5 documents per knowledge base and Pro plans get 200. A single document can have at most 500 chunks. Split anything longer into smaller files.`,
  },
  {
    title: "Plans and limits",
    content: `There are two plans, and they differ only in their limits.

The Free plan includes 2 knowledge bases, 5 documents per knowledge base and 100 chat messages a month. Citations, sharing and analytics are included.

The Pro plan includes 50 knowledge bases, 200 documents per knowledge base and 10,000 messages a month. Upgrades go through Stripe, set up by whoever runs the server with their own keys and price. A server without Stripe keys has no paid plan.

A message is one question a visitor sends. The bot's replies are not counted.`,
  },
  {
    title: "Source citations",
    content: `Every answer lists the passages it was built from. Each one shows the document title, a short preview and a similarity score, so readers can see how close the match was. Higher means closer. A passage that has nothing in common with the question scores around zero, sometimes a little below. Answers whose best passage scores under the cutoff are flagged as low confidence in the analytics tab. The cutoff is 0.50 with OpenAI embeddings and 0.10 in demo mode, where search matches on keywords.

Citations are always on. Click a citation number to read the full passage with the quoted sentences marked.`,
  },
  {
    title: "Sharing your bot",
    content: `Each knowledge base gets a public chat page at /chat/<your-public-id>. Turn on "Make bot public" in settings to get the link. Visitors don't need an account. You can set the bot's name, accent color, system prompt and welcome message.

Public chat sessions are anonymous, but messages stay tied to their session so a visitor can ask follow-up questions. The bot keeps the last 8 turns as context.`,
  },
  {
    title: "The analytics tab and the feedback loop",
    content: `Open a knowledge base and click the Analytics tab. It shows the share of answers readers marked helpful, the number of low-confidence answers, questions per day over the last 14 days, your most cited sources, and a "Needs a better answer" list. That list holds every question where the best match scored under the cutoff or a reader gave a thumbs-down.

The list tells you which documents to write next. Add a document that covers one of those questions and the next person who asks gets a cited answer.`,
  },
];

let ensurePromise: Promise<{ publicId: string; welcomeMessage: string; accentColor: string; name: string }> | null = null;

/**
 * Idempotently create the landing-page demo bot. Safe to call concurrently —
 * we cache the in-flight promise so parallel requests don't race the seed.
 *
 * If the demo KB already exists, we return its metadata without re-seeding.
 */
export function ensureDemoBot() {
  if (!ensurePromise) {
    ensurePromise = doEnsure().catch((err) => {
      // Reset on error so a future request can retry.
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

async function doEnsure() {
  // Cross-process serialization. We run the entire seed inside a transaction
  // and take a Postgres advisory lock at the start. Any other API process
  // that races us into ensureDemoBot() will block here until we commit (or
  // rollback), then re-read the now-seeded rows and short-circuit. This is
  // the only safe way to guarantee idempotency without unique-constraint
  // gymnastics on every row.
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${DEMO_SEED_LOCK_KEY})`);

    // 1) System user — upsert by primary key.
    await tx
      .insert(usersTable)
      .values({
        id: DEMO_USER_ID,
        email: DEMO_USER_EMAIL,
        name: "Live demo",
        plan: "pro", // Demo bot shouldn't hit the free message quota.
      })
      .onConflictDoNothing({ target: usersTable.id });

    // 2) KB — upsert by publicId (which is unique). Fetch back the row we
    // either just wrote or that already existed.
    const candidateKbId = nanoid();
    await tx
      .insert(knowledgeBasesTable)
      .values({
        id: candidateKbId,
        publicId: DEMO_PUBLIC_ID,
        userId: DEMO_USER_ID,
        name: DEMO_KB_NAME,
        description: "Ask Cited Docs Chatbot about itself.",
        systemPrompt:
          "You answer questions about Cited Docs Chatbot for people visiting its landing page. Answer using the provided context. Keep it short and concrete. If the answer isn't in the context, say so and suggest the visitor sign up and try it on their own documents.",
        welcomeMessage: DEMO_WELCOME,
        accentColor: DEMO_ACCENT,
        isPublic: true,
      })
      .onConflictDoNothing({ target: knowledgeBasesTable.publicId });

    const [kb] = await tx
      .select()
      .from(knowledgeBasesTable)
      .where(eq(knowledgeBasesTable.publicId, DEMO_PUBLIC_ID));
    if (!kb) {
      // Should be impossible after the upsert above.
      throw new Error("Demo KB upsert failed: no row found after insert.");
    }
    const kbId = kb.id;

    // 3) Repair-or-seed missing docs by title. We only insert docs whose
    // title isn't already present, and we only embed the missing ones —
    // so a partial previous run is healed on the next call without
    // duplicating any work that did succeed.
    const titles = DEMO_DOCS.map((d) => d.title);
    const existingDocs = await tx
      .select({ title: documentsTable.title })
      .from(documentsTable)
      .where(
        and(
          eq(documentsTable.knowledgeBaseId, kbId),
          inArray(documentsTable.title, titles),
        ),
      );
    const have = new Set(existingDocs.map((d) => d.title));
    const missing = DEMO_DOCS.filter((d) => !have.has(d.title));

    if (missing.length === 0) {
      return {
        publicId: kb.publicId,
        welcomeMessage: kb.welcomeMessage || DEMO_WELCOME,
        accentColor: kb.accentColor || DEMO_ACCENT,
        name: kb.name,
      };
    }

    logger.info({ kbId, missing: missing.length }, "Seeding the landing-page demo bot");

    for (const doc of missing) {
      const chunks = chunkText(doc.content);
      if (chunks.length === 0) continue;
      const embeddings: number[][] = [];
      for (let i = 0; i < chunks.length; i += 96) {
        const slice = chunks.slice(i, i + 96);
        const part = await embedTexts(slice);
        embeddings.push(...part);
      }
      const docId = nanoid();
      await tx.insert(documentsTable).values({
        id: docId,
        knowledgeBaseId: kbId,
        title: doc.title,
        charCount: doc.content.length,
      });
      await tx.insert(documentChunksTable).values(
        chunks.map((content, i) => ({
          id: nanoid(),
          documentId: docId,
          knowledgeBaseId: kbId,
          chunkIndex: i,
          content,
          embedding: embeddings[i],
        })),
      );
    }

    logger.info({ kbId, publicId: DEMO_PUBLIC_ID, seeded: missing.length }, "Demo bot ready.");

    return {
      publicId: kb.publicId,
      welcomeMessage: kb.welcomeMessage || DEMO_WELCOME,
      accentColor: kb.accentColor || DEMO_ACCENT,
      name: kb.name,
    };
  });
}
