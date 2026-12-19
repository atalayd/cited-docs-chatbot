# Cited Docs Chatbot

Cited Docs Chatbot turns a handful of documents into a chatbot that answers only from them and shows the passage behind every answer. It also keeps a list of the questions it couldn't answer well, so you know which document to write next.

![A cited answer: the hotel limit quoted from the expense policy, with the four passages the search returned and their scores against the 0.10 cutoff](docs/cited-answer.png)

## What you can do

- Add documents by pasting text, uploading a .txt or .pdf file, or giving a web page URL.
- Ask questions in a chat. The matching passages appear with their similarity scores before the answer starts streaming.
- Hover a citation like [1] to highlight its passage, or click it to read the full chunk with the quoted sentences marked.
- Reload the chat page and the conversation comes back with its sources and scores. New chat starts over.
- Open Analytics to see question volume, thumbs up and down, the documents answers cite most and the "Needs a better answer" list.
- Make a bot public and share its chat page, or paste a script tag into any site to get a floating chat bubble.

![The Needs a better answer list: a taxi question a reader marked unhelpful, plus parental leave and wifi questions whose best match was under the cutoff](docs/needs-a-better-answer.png)

## Try it in two minutes

You need Node 22 or newer and pnpm 10. You don't need an account, an API key or a database. If you don't have pnpm, run `corepack enable` first. Corepack comes with Node 22 and 24, and it installs the pnpm version pinned in `package.json`.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3500. The app starts with a made-up company handbook already loaded and two weeks of past questions in Analytics. Then:

1. Go to Knowledge Bases, open "Acme Rocket Co. handbook" and click Open Chat. Pick "What is the hotel limit per night?". The answer quotes the expense policy and cites it.
2. Pick "Can I bring my dog to the office?". Nothing in the handbook covers it, so the bot says so and shows how low the best match scored.
3. Go back to the knowledge base and open the Analytics tab. The dog question is now in "Needs a better answer".
4. In the Documents tab, click Paste Text and add a line such as "Dogs are welcome in the office on Fridays." Ask the dog question again and it gets a cited answer.

The Landing Page link in the sidebar opens the public front page, which has a second bot that answers questions about this app from six short help pages.

A yellow banner and a "Demo answers" badge mark this mode. Without an OpenAI key, search matches on shared keywords and the answer is made of sentences quoted from the documents. Everything else (ingestion, citations, analytics, sharing, the embed bubble) runs the same code it would with a key.

Other commands:

```bash
pnpm test        # API tests: chunking, retrieval, the demo flow over HTTP
pnpm typecheck
pnpm build && pnpm start   # production build, app and API on http://localhost:3501
```

## How it works

```mermaid
flowchart LR
  A["Text, .txt, .pdf or URL"] --> B["Chunks of 1,000 characters,<br/>150 overlap"]
  B --> C["Embedding per chunk"]
  C --> D[("Postgres + pgvector")]
  Q["Question"] --> E["Embedding"]
  E --> D
  D -- "5 closest chunks" --> F["Answer citing [1], [2]"]
  D -- "best score" --> G["Analytics: under the cutoff<br/>goes to Needs a better answer"]
```

Each document is split into overlapping chunks that try to end on a word boundary. Every chunk gets an embedding: a list of numbers that stands for what the text is about, so two passages on the same topic get similar numbers even when they use different words. The question gets one too. Search picks the five chunks closest to it by cosine similarity, counting only documents that have finished processing. The answer is written from those chunks with numbered citations, and the passages, the best score and the documents its [n] markers point to are saved with it. Answers whose best score falls under the cutoff (0.50 with OpenAI embeddings, 0.10 for the keyword matcher) show up in Analytics.

The repo is a pnpm workspace. `apps/api` is an Express server, `apps/web` is a React app built with Vite, and `lib/` holds the database schema and migrations, the OpenAPI spec and the generated client.

## Connect real services

All of these are optional. Copy `.env.example` to `.env` and fill in what you want.

- `OPENAI_API_KEY` switches to text-embedding-3-small for search and GPT-4o-mini for answers. You can also paste a key in Settings while the app runs; documents already loaded are embedded again with the new model.
- `DATABASE_URL` points at your own Postgres. It needs the pgvector extension. Migrations run on startup.
- `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` turn on sign-in, so each person gets their own bots. Set both or neither.
- `ADMIN_EMAILS` is a comma-separated list of accounts that can open the Admin Studio.
- The Stripe and Resend keys turn on Pro upgrades and email. Without them the billing endpoints answer that Stripe is not configured.

## Good to know

- With no `DATABASE_URL` the database lives in memory. Restarting the server wipes your changes and loads the demo again.
- The keyword matcher doesn't know synonyms, so "cab" won't find a passage about taxis. Its scores run low and can dip slightly below zero, which is why its cutoff is 0.10 instead of 0.50.
- Without Clerk keys everyone who can reach the server shares one demo account. Don't put that mode on the public internet.
- A document can have at most 500 chunks, roughly 430 KB of text. Longer ones fail with a "Document too large" message.
- URL import reads one page with a plain HTTP request. Pages that build their content with JavaScript come back mostly empty.
- Top cited sources counts a document when an answer cites it with an [n] marker. With OpenAI the model decides where the markers go, so a passage it used without citing isn't counted.
- Deleting a document happens right away, with no confirmation step.
- The OpenAI, Postgres, Clerk, Stripe and Resend code paths haven't been tested against live accounts in this version. The tests and screenshots all use demo mode.

## Licence

MIT. See [LICENSE](LICENSE).
