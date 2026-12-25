# REDACT

The first identity removal agent on Solana. Paste the link where you found yourself: the agent reads the page, finds who runs the site, writes the legal erasure request and sends it in your name.

- Site: https://redactf4ryou.com
- X: https://x.com/Redactf4ryou
- Token: `$REDACTOR` on Solana, `FQJVGwwurbxmnj6L55xMJiXmrVw54wgndEjSfr9zdact`

## What it does

1. **Reads the link.** The agent opens the page you give it and checks that your name is on it.
2. **Finds the right desk.** It recognises the operator from a list of 64 checked sources, or reads the site's own privacy and legal pages to find its privacy mailbox.
3. **Writes the request.** GDPR Art. 17 in the EU, UK GDPR in the UK, CCPA in the US, in the language of the country it writes to (English, French, Spanish, German, Italian).
4. **Sends it in your name.** After you confirm your email with a code and tick the mandate. You are in copy and replies come to you.
5. **Keeps the clock.** One month in the EU and the UK, 45 days in the US, then a follow-up letter and the regulator's complaint link.

There is also a country sweep: pick the US, UK, France, Spain, Germany or Italy and the request goes to every listed source there that takes email.

## Limits built in

- REDACT does not look people up by name. It only removes the person making the request.
- The agent only writes to a privacy, legal or contact mailbox on the site's own domain, or to a known operator's published contact.
- The agent only fetches public http(s) pages; private and local addresses are refused.
- No copy of the identity file is stored on the server. It passes through at the moment of sending.
- REDACT is a tool, not a law firm, and no site is guaranteed to comply.

## Access

Sending is reserved to wallets that hold 100,000 `$REDACTOR`. The wallet signs a plain message (no transaction) and the server reads the balance. Reading a page and writing the request stay open to everyone.

## Stack

- Vite, React 19, TypeScript for the site (`src/`)
- Vercel Functions for the agent, email verification and sending (`api/`)
- Resend for email, sent from the project's own domain with SPF, DKIM and DMARC
- `src/data/targets.ts`: the 64 sources and their contacts; `research/brokers.json` keeps where each contact was read

## Run it

```bash
npm install
```

```bash
npm run dev
```

The site alone runs with `npm run dev`. The server functions need the variables listed in `.env.example` and run with `npx vercel dev`.

## Source contacts

Privacy contacts change. Each one was read on the operator's own site or in an official data broker registry in December 2026. Corrections are welcome through an issue.

## White paper

[REDACT White Paper v1.0](public/whitepaper.pdf) (25 December 2026). Roadmap: [ROADMAP.md](ROADMAP.md).
