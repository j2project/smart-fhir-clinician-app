# 0005: React with Vite, not Next.js

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
The app opens inside another system, behind a sign-in, for one patient. The notes summarizer in the same series uses Next.js, so people will ask why this one doesn’t.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| React with Vite | A small set of files that any host can serve. The same tools as five other repos | No server part to grow into |
| Next.js | A server that could hold the sign-in | On GitHub Pages that server doesn’t exist, so only its limits would remain |

## Decision
Vite. Nothing here should be found by a search engine or made on a server, and the host has none.

## What follows
A later version with a server gets a small one of its own. The screens don’t have to move.

## When to look again
When the app gets a server and public pages at the same time.
