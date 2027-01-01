# 0002: The sign-in stays in the browser tab and isn’t renewed

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
Without a server, the browser has to hold the pass. The standard for browser apps (RFC 10017) allows that for a public client with PKCE. It also says that no place in the browser fully protects it.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| Session storage, no renewal | Ends within the hour, and with the tab. Survives a reload | A script that gets in can read it. A browser that restores its last session can bring it back until the hour is over |
| Memory only | Harder to reach | Every reload means a new sign-in. The sign-in package keeps its state in session storage anyway |
| Local storage with renewal | Nobody signs in twice | A stolen pass keeps working for days. Shared by all tabs, so two patients could mix |

## Decision
Session storage without renewal. It’s what the sign-in package does, and an hour is longer than one visit. The app doesn’t ask for `offline_access`.

## What follows
- Clinicians will see the “signed out” state, so it needs a good screen (R16).
- The page may not contain anything that runs text as code (R19, R20).
- The threat model keeps this as something that remains (T4).

## When to look again
When there is a server, or when visits in a test run longer than an hour.
