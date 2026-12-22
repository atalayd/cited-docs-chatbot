# Cited Docs Chatbot

A chatbot that answers from the documents you give it and shows the passage behind each answer. When they don't cover a question it says so, and the question goes on a list of things you still need to write.

![The chatbot quotes the hotel limit with a citation, then is asked about dogs in the office and says it could not find an answer, showing that the closest passage scored 0.05 against a 0.10 cutoff](docs/answer-or-admit.gif)

[Open the chat in your browser](https://www.atalaydurdu.com/live/cited-docs-chatbot#/chat/acme-handbook). There is nothing to install and the company handbook is made up. No AI model is connected there, so answers quote the documents word for word.

## Things to try

1. Ask "Can I bring my dog to the office?". On a computer screen a box appears beside the chat: press "Add it and ask again" and compare the two answers and their scores.
2. Ask for the hotel limit, then click the small 1 at the end of the answer.
3. Click "See the owner's side" and open the Analytics tab. Under "Needs a better answer", one question scored above the cutoff. See why it is on the list anyway.

## How it works

```mermaid
%%{init: {"flowchart": {"rankSpacing": 26, "nodeSpacing": 22}}}%%
flowchart LR
  A["Text, .txt,<br/>.pdf or URL"] --> B["Chunks of<br/>1,000 characters,<br/>150 overlap"]
  B --> C["Embedding<br/>per chunk"]
  C --> D[("Postgres +<br/>pgvector")]
  Q["Question"] --> E["Embedding"]
  E --> D
  D -- 5 closest chunks --> F["Answer citing<br/>[1], [2]"]
  D -- best score --> G["Analytics: under<br/>the cutoff goes to<br/>Needs a better<br/>answer"]
  F ~~~ gap["&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"]
  style gap fill:none,stroke:none
```

Each document is split into overlapping chunks, and each chunk gets an embedding, a list of numbers that stands for what the text is about. The question gets one too. Search picks the five chunks closest to it and the answer is written from those, with numbered citations.

The passages and their scores reach the page before the first word of the answer. I wanted a reader to see what the answer is built from, and when a reply is poor you can tell whether search found the wrong text or the writing went wrong. A score cutoff marks weak matches: 0.50 with OpenAI embeddings and 0.10 for the keyword matcher used without a key. Without a key the cutoff also makes the bot decline to answer. With OpenAI the model is told to say when the passages don't answer the question, and the cutoff decides what goes on the list.

The online demo runs inside your browser tab. The repository is the full version, with an Express API in `apps/api`, a React app in `apps/web` and the database schema in `lib/`.

## Run it yourself

You need Node 22 or newer and pnpm 10. If you don't have pnpm, run `corepack enable` first.

```bash
git clone https://github.com/atalayd/cited-docs-chatbot.git
cd cited-docs-chatbot
pnpm install
pnpm dev
```

Open [localhost:3500](http://localhost:3500), go to Knowledge Bases and click Open Chat on the handbook. You need no account, API key or database. The app starts with the made-up handbook and two weeks of past questions, and a yellow banner marks demo mode. Without an OpenAI key, search matches shared keywords and answers are sentences quoted from the documents. The "Add it and ask again" box belongs to the online demo, so here you add the line with Paste Text in the Documents tab.

## Good to know

- The OpenAI, Postgres, Clerk, Stripe and Resend code paths haven't been tested against live accounts in this version. The tests and animation use demo mode.
- The keyword matcher doesn't know synonyms, so "cab" won't find a passage about taxis.
- With no `DATABASE_URL` the database lives in memory, and restarting the server loads the demo again.
- Without Clerk keys everyone who can reach the server shares one demo account. Don't put that mode on the public internet.
- A document can have at most 500 chunks, roughly 430 KB of text.

[Connecting real services and more notes](docs/setup.md) · [MIT licence](LICENSE)
