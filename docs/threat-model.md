# Threat model: SMART on FHIR Clinician App

Status: built, version 0.1.0. December 31, 2026. Scope: the browser app, its sign-in and what it reads. Out of scope: the record system itself, the clinician’s computer, GitHub. This is not a claim of security, compliance or certification.

## What needs protecting

1. The pass. Whoever has it can read that patient’s records until it ends.
2. The right patient on the screen.
3. The difference between “not allowed” and “nothing there”.

## Threats

“How bad, how likely” is a judgment, not a measurement. It’s made for a real version, because with made-up patients nothing here could hurt anyone.

| ID | Flow | What could go wrong | Kind | How bad, how likely | Control | Tested by | What remains |
|---|---|---|---|---|---|---|---|
| T1 | F2 | Someone sends a link that starts the app with their own server, and the clinician signs in there | Spoofing | High, likely | Only servers on the list. A strange address gets a page and no request. The sign-in has to be at the server’s own origin | R1, R2 | A clinician can be fooled by a copy of the whole app at another address |
| T2 | F4 | Someone catches the code on its way back and uses it | Spoofing | High, possible | PKCE with S256, required and not only “if supported”, and our own `state` | R2, R3 | A program on the same computer that reads the browser’s memory |
| T3 | F4 | An answer from another sign-in is slipped in, and the wrong visit opens | Tampering | High, possible | `state` has to match, and it counts once. A new launch clears the old visit first. Each tab keeps its own visit. An answer that comes after the visit was left changes nothing, and a tab that had a visit never opens the demo patient by itself | R3, R9, R17 | A person who confuses two open tabs. The patient’s name stays at the top of both |
| T4 | F4 | A script that got into the page reads the pass | Information disclosure | High, possible | No HTML from records, few packages, a content policy that allows searches and other calls only to listed servers, no long-lived pass. The finished build writes neither the code nor the pass to the browser’s console | R19, R20, R23 | The standard for browser apps says no place in a browser fully prevents this. It’s why a real version needs a server. The content policy doesn’t stop a script from sending the whole page to another address with the pass in it. “Sign out” takes the pass out of the tab. It doesn’t end it at the record system. `npm run dev` still prints the code and the pass in the console, because the sign-in package does that and only the finished build leaves it out |
| T5 | F6 | The link to more results points to another address, and the pass is sent there | Information disclosure | High, unlikely | Origin and path are compared, not the first letters. `server.org.example.com` begins like `server.org`. No redirect is followed with the pass | R10 | Nothing known |
| T6 | F6 | A record contains code or a sentence that tries to give orders | Tampering | Medium, possible | Shown as text only. The app has no AI that could follow it | R19 | A person can still believe a false sentence in a record |
| T7 | F6 | A record of another patient is mixed in | Tampering | High, unlikely | Every record has to name this patient | R14 | Two charts that the hospital itself has mixed up. A record that names its patient by another kind of address is left out, and counted |
| T8 | F5 | A patient’s id in an address ends up in a log | Information disclosure | Medium, likely | Searches go by `POST`. No analytics on chart pages | R28 | The patient’s own record is read by its address, so that id can still end up in a log of the record system |
| T9 | F6 | The server stops half way, and a short list looks complete | Tampering | High, possible | The panel says how many are shown, that there are more, and what was left out. A value isn’t called the latest when one that was left out could be newer. A warning from the server is passed on | R7, R11, R12 | A server that leaves records out and says nothing |
| T10 | F1 | Someone changes the app’s files or a package it uses | Tampering | High, unlikely | Locked versions, updates by pull request, checks before publishing, steps pinned to a commit | Not tested: nobody reads the packages’ code | A bad update that passes every check. And what a package does without a word: the first review found that the one for the sign-in prints the pass |
| T11 | F1 | Another page on the same GitHub address reads the pass, because all project pages of an account share one origin | Information disclosure | High in a real version, unlikely here | The pass opens made-up patients only. Links leave in a new tab without a way back. The pass leaves the tab when it ends | R16, R23 | A person who opens a sister page in the same tab. A real version needs its own address |
| T12 | F4 | A server grants less than was asked, and the gap looks like “nothing there” | A gap nobody sees | High, likely | Granted permissions are read in detail, also narrower ones | R5, R6 | A server that filters and doesn’t say so |
| T13 | F3 | The app asks for more than it needs, and a stolen pass opens more than one chart view | Elevation of privilege | Medium, common in general | Five permissions, all read-only, each with its reason in the specification. No renewal | R4 | A server can grant more than was asked. The app doesn’t use it, and the pass still opens it |
| T14 | F4 | A link with an error text of its own makes the app say something false, such as a phone number to call | Spoofing | Medium, possible | The app knows a few error codes and says them in its own words. The text in the link is thrown away | R27 | The code itself can be false. All it does is end the visit in that tab |

## Did we do a good enough job?

Partly. Each control in the table has a test, except the one for T10.

On December 31, 2026, an AI reviewer that had no part in building the app went through it. It ran the sign-in against the stand-in server and once against the practice server, sent the app odd and false records, took out 22 guards one by one to see if a test notices, and compared these papers with the code. It found one thing that is serious: the sign-in package printed the code and the pass in the browser’s console, also in the finished build. It’s gone from there, and a test reads the console during a whole visit. Three guards had no test that noticed. They have one now. Everything else it found stands in the list of [defects](defects.md).

That was still an AI, and not a person. No person from the field has looked at this app: no clinician, and nobody who reviews security for a living. Before a real version, both have to.

Building it changed three things here. The practice server turned out not to enforce permissions, so R5 rests on the app alone. T14 is new. And the rule for the sign-in address in T1 is stricter than planned.

Not looked at: what happens inside a record system’s own window, attacks on the practice server, and a shared computer where the last person didn’t sign out. Do it again when the app gains a server, a second record system or the right to change something.
