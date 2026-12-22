# Setup and notes

The app runs without any of this.

## Connect real services

Copy `.env.example` to `.env` and fill in what you want.

- `OPENAI_API_KEY` switches to text-embedding-3-small for search and GPT-4o-mini for answers. You can also paste a key in Settings while the app runs; documents already loaded are embedded again with the new model.
- `DATABASE_URL` points at your own Postgres. It needs the pgvector extension. Migrations run on startup.
- `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` turn on sign-in, so each person gets their own bots. Set both or neither.
- `ADMIN_EMAILS` is a comma-separated list of accounts that can open the Admin Studio.
- The Stripe and Resend keys turn on Pro upgrades and email. Without them the billing endpoints answer that Stripe is not configured.

## Other commands

```bash
pnpm test        # API tests: chunking, retrieval, the demo flow over HTTP
pnpm typecheck
pnpm build && pnpm start   # production build, app and API on http://localhost:3501
```

## What else the app does

- Add documents by pasting text, uploading a .txt or .pdf file, or giving a web page URL.
- Reload the chat page and the conversation comes back with its sources and scores. New chat starts over.
- Analytics shows question volume, thumbs up and down and the documents answers cite most.
- Make a bot public and share its chat page, or paste a script tag into any site to get a floating chat bubble.
- The Landing Page link in the sidebar opens the public front page, which has a second bot that answers questions about this app from six short help pages.

## Notes

- Restarting the server without `DATABASE_URL` wipes your changes.
- Keyword scores run low and can dip slightly below zero, which is why that cutoff is 0.10 instead of 0.50.
- A longer document than the 500 chunk limit fails with a "Document too large" message.
- URL import reads one page with a plain HTTP request. Pages that build their content with JavaScript come back mostly empty.
- Chunks overlap and try to end on a word boundary. Search uses cosine similarity and counts only documents that have finished processing. The passages, the best score and the documents the [n] markers point to are saved with each answer.
- Top cited sources counts a document when an answer cites it with an [n] marker. With OpenAI the model decides where the markers go, so a passage it used without citing isn't counted.
- Deleting a document happens right away, with no confirmation step.
