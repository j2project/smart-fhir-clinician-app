# 0001: The demo runs on GitHub Pages, without a server

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
People should be able to try the app from a link, without an account. The app needs an address that a record system can open.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| GitHub Pages | Free, public, the same as the other repos, published only when the checks pass | No server code and no response headers |
| A host with a server | The sign-in could stay on the server | An account, limits to watch, and something to keep running |
| No online demo | Nothing to look after | A visitor has to install it, and most won’t |

## Decision
GitHub Pages. The app only reads made-up records, so the weaker place for the sign-in can’t hurt anyone.

## What follows
- The sign-in has to live in the browser (0002).
- The content policy has to be written in the page itself. It can’t say who may frame the page.
- The README has to say that a real version needs a server.

## When to look again
When the app should read anything that isn’t made up, or when one of the repos gets a free host with a server.
