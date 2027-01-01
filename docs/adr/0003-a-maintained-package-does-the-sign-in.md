# 0003: A maintained package does the sign-in

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
A sign-in has about ten steps, and a mistake in one of them doesn’t show. A package takes that work off us, and it’s code that nobody here has read line by line.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| `fhirclient` 3.0.2 | Written and used by the SMART community, both ways in | Its default for PKCE is “if supported”. Its own `state` has about 95 bits, and SMART asks for 122. It keeps its state in session storage. One more package to update |
| Our own code, about 200 lines | Every step visible, no package | We would be the only ones looking for mistakes in it |
| A general sign-in package | Well tested | It doesn’t know `launch`, `iss` or the patient, so half of it would be ours again |

## Decision
`fhirclient`, wrapped in one file. The wrapper checks the server list first, then reads the settings itself: without an address for the sign-in, the package would go on without one. It sets PKCE to “required”, passes a `state` from the browser’s crypto functions and gives the rest of the app a small type of its own. The skill to show is knowing the steps and testing them, not writing them again.

## What follows
- Only `src/smart/session.ts` may import it. A test enforces that (`test/parts.test.ts`).
- The stand-in server in the tests checks each step from the other side, so we notice if an update changes one.
- Its size counts toward the 200 kB. The app loads it only when somebody signs in, which takes about 11 kB off the first download.
- It puts the code from the address into its request without encoding it, and it would read more from the address than it needs. The wrapper encodes the code, and the launch page empties the address first.
- It prints the code and the pass in the browser’s console. The finished build leaves those calls out, and two tests look for them. `npm run dev` still prints them.
- It can’t be told to stop waiting. The wrapper counts ten seconds for each step, and throws away what comes later.

## When to look again
When it has had no update for a year, or when it can’t be told to require PKCE.
