# Technical specification: SMART on FHIR Clinician App

Version 0.1.0. A prototype on made-up data. Not for clinical use.

Status: built, version 0.1.0. December 31, 2026. The number of a requirement stands at the start of each test that checks it.

## 1. Purpose and scope

Show one patient’s chart inside the clinician’s own work, and never let “not allowed to look” pass for “nothing there”.

**In scope**
- Two ways in: opened from a health record system, or opened by itself with a patient chosen at sign-in.
- Five record types: patient, problems, medicine orders, allergies and observations. Observations fill two panels, vital signs and results. All read-only.
- A panel that compares the permissions the app asked for with the ones it got.
- The same screens on records that come with the app, with no sign-in and no network.

**Out of scope:** changing a record, notes and documents, more than one patient at a time, a server of its own, staying signed in, showing who is signed in, and any advice about care.

## 2. Requirements

| ID | The app must | Checked by |
|---|---|---|
| R1 | Start a sign-in only with a record server on its list. Any other address gets a page that says why, and no request is sent there | Unit and browser tests: `test/sign-in.test.ts`, `e2e/sign-in.spec.ts` |
| R2 | Refuse a record server whose settings don’t offer PKCE with S256, name no address for the sign-in, or name one at another origin | Unit and browser tests: `test/sign-in.test.ts` for each, `e2e/sign-in.spec.ts` |
| R3 | Send `aud`, an S256 challenge and a `state` of its own with at least 122 bits of chance, as SMART requires. Stop if another `state` comes back | Unit and browser tests: `test/sign-in.test.ts`, and `e2e/sign-in.spec.ts` against the stand-in server |
| R4 | Ask only for the permissions in section 4, and `launch` or `launch/patient`, depending on the way in | Unit test: `test/permissions.test.ts`, `test/sign-in.test.ts`, which compare the request with the table |
| R5 | Read the permissions that were granted, also narrower ones such as “lab results only”, and never ask the server for anything outside them | Unit and browser tests: `test/permissions.test.ts`, `test/reader.test.ts`, and `e2e/sign-in.spec.ts`, which counts the requests |
| R6 | Say “Not allowed” on a panel whose permission is missing, and “Only a part was allowed” when it’s narrower than asked. Never show either as empty | Unit and browser tests: `test/domain.test.ts`, `test/words.test.ts`, `e2e/sign-in.spec.ts` for each panel |
| R7 | Say “Nothing on file” only after a search that was allowed, worked, came without a warning and found nothing | Unit and browser tests: `test/domain.test.ts`, `e2e/flow.spec.ts`, `e2e/sign-in.spec.ts` |
| R8 | Show name, birth date and record number of the patient at the top of every chart screen. Say above them when the record isn’t active, was replaced by another one, or has a condition the app doesn’t know | Unit and browser tests: `test/check.test.ts`, `test/first-review.test.ts`, `e2e/flow.spec.ts`, `e2e/sign-in.spec.ts`, `e2e/first-review.spec.ts` |
| R9 | Clear every record and the old sign-in before a new launch begins. A tab that had a visit never shows the demo by itself: it says what happened, and the person chooses | Browser test: `e2e/sign-in.spec.ts`: two launches, two patients, in one tab and in two. `e2e/first-review.spec.ts`: a reload at a bad moment, and a page that Chrome kept in memory |
| R10 | Follow a link to more results only if its origin and path belong to the same record server | Unit test: `test/reader.test.ts` with other addresses, also one that only begins the same |
| R11 | Ask for the newest first and stop after 200 records for one search. Say how many were read and that there are more, also when the server counted more than it sent. If there are more, look at the dates: when they don’t run from new to old, don’t call anything “latest”. The same when a record that was left out could be newer. Claim an order only when every record has what it’s sorted by | Unit and browser tests: `test/domain.test.ts`, `test/reader.test.ts`, `test/first-review.test.ts`, `e2e/sign-in.spec.ts`, `e2e/first-review.spec.ts` |
| R12 | Check every record’s shape before a screen sees it. Leave out one that fails, and count it on the panel. The same for the parts of one observation | Unit and browser tests: `test/check.test.ts`, `test/first-review.test.ts`, `e2e/first-review.spec.ts` |
| R13 | Show only records that count for the panel (section 5), and list the others with the reason | Unit and browser tests: `test/domain.test.ts` for each status, `e2e/flow.spec.ts` |
| R14 | Refuse a record filed under another patient, and don’t say what was in it | Unit and browser tests: `test/check.test.ts`, `e2e/sign-in.spec.ts` |
| R15 | Show both blood pressure numbers from their codes, never from their order, and never break a line inside one | Unit and browser tests: `test/check.test.ts`, `e2e/flow.spec.ts`, `e2e/sign-in.spec.ts` |
| R16 | When the sign-in runs out, say so, keep the screen readable, mark it with the time it was read, and offer the right way back: open the app from the chart again, or sign in again if it was opened by itself | Browser test: `e2e/sign-in.spec.ts` with a sign-in of 3 seconds, for both ways in |
| R17 | Turn each kind of server answer into one plain message with a way on: 401, 403, 404, 429, 5xx, no answer. Each step of the sign-in gets ten seconds, each search twenty. The way out is there from the start, and an answer that comes too late changes nothing | Unit and browser tests: `test/reader.test.ts`, `test/words.test.ts` for each, `test/sign-in.test.ts`, `e2e/first-review.spec.ts` |
| R18 | Repeat only reading, at most twice. Wait as long as the server asks. If the browser isn’t allowed to read that, wait 5 seconds, then 20. If it asks for more than a minute, stop and say so | Unit and browser tests: `test/reader.test.ts` with a fake clock, `e2e/sign-in.spec.ts` |
| R19 | Show text from a record as text. It never becomes part of the page’s code | Unit and browser tests: `test/check.test.ts`, `test/parts.test.ts`, and `e2e/sign-in.spec.ts` with a planted script |
| R20 | Allow connections only to the servers on the list, by the page’s content policy | Browser test: `e2e/build.spec.ts` reads it, `e2e/sign-in.spec.ts` tries another address |
| R21 | Work completely on the records that come with it, with the network off once the page is there | Browser test: `e2e/flow.spec.ts`, offline |
| R22 | Say on every screen which of the two it’s using: a practice server or the app’s own records | Browser test: `e2e/flow.spec.ts`, `e2e/sign-in.spec.ts` |
| R23 | Keep the sign-in in this tab only, remove it at sign-out, and never write it to the browser’s console. Open every link out of the app in a new tab that can’t reach this one | Unit and browser tests: `test/sign-in.test.ts`, `e2e/sign-in.spec.ts`, `e2e/flow.spec.ts`. `e2e/first-review.spec.ts` reads the console, `e2e/build.spec.ts` the finished files |
| R24 | Pass automated WCAG 2.2 AA checks in every view, light and dark, and fit five widths from 320 to 1440 px | Browser test: `e2e/quality.spec.ts` for the views in `e2e/views.ts`, `e2e/sign-in.spec.ts` for a visit |
| R25 | Keep “no known allergies”, “nobody asked” and “nothing on file” apart, by their codes. “None known” looks like a fact only when it’s active, confirmed, and no other record speaks against it | Unit and browser tests: `test/check.test.ts`, `test/domain.test.ts`, `test/first-review.test.ts`, `e2e/flow.spec.ts`, `e2e/first-review.spec.ts` |
| R26 | Say so when every record of a panel was left out, with the reasons | Unit and browser tests: `test/words.test.ts`, `e2e/flow.spec.ts` |
| R27 | Say in its own words why a sign-in came back with an error, and read nothing. The server’s text isn’t shown, because anybody can put one into a link | Unit and browser tests: `test/sign-in.test.ts`, `e2e/sign-in.spec.ts` |
| R28 | Send searches by `POST`, so what is searched for isn’t in an address | Unit and browser tests: `test/reader.test.ts`, and `e2e/sign-in.spec.ts`, where the stand-in server looks at the method |

## 3. How the two ways in differ

| | Opened from a record system | Opened by itself |
|---|---|---|
| Starts with | `iss` and `launch` in the address | The button “Open it with the practice server” |
| Extra permission | `launch` | `launch/patient` |
| Who chooses the patient | The record system already has | The clinician, on the server’s own page |
| What comes back | The patient, and whether the app must show a patient banner | The patient |
| When the sign-in runs out | The launch code worked once. The clinician opens the app from the chart again | A new sign-in. Another patient means a new visit (R9) |

The app always shows its own banner (R8), whatever `need_patient_banner` says. One rule is easier to trust than two.

## 4. Permissions

| Asked for | Why | Without it |
|---|---|---|
| `patient/Patient.r` | The banner | The app stops: it can’t say whose chart this is |
| `patient/Condition.rs` | Problems | That panel says “Not allowed” |
| `patient/MedicationRequest.rs` | Medicine orders | The same |
| `patient/AllergyIntolerance.rs` | Allergies | The same, in the color for “stopped”, because this one can hurt somebody |
| `patient/Observation.rs` | Vital signs and results | The same |

It doesn’t ask for `offline_access`: a short sign-in is enough for one visit. It doesn’t ask who the clinician is (`openid fhirUser`) either. It has no use for that, and the name would need one more permission.

The practice server doesn’t enforce any of this: a pass without `patient/Condition.rs` still opens the problems there. So keeping to the permissions is the app’s own work, and the tests count what leaves the page.

A server may grant less than a whole type, for example `patient/Observation.rs?category=…laboratory`. Then the vital signs panel says “Not allowed”, and results are shown. A permission with a limit the app can’t use, or one without the right to search, isn’t called missing. The panel says that the app can’t use it.

Vital signs and results are two searches, by the categories `vital-signs` and `laboratory`. So 200 blood pressures can’t push the results out, and “narrower than asked” is judged for each panel.

## 5. What counts in each panel

| Panel | Shown | Left out, with the reason | Order |
|---|---|---|---|
| Problems | Active, recurrence, relapse | Refuted, entered in error, and sentences such as “no known problems”. Inactive, in remission and resolved ones are counted as “earlier” | Newest first, by the start, then by the day it was written down |
| Medicine orders | Orders that are active or on hold | Entered in error, unknown, drafts, proposals, plans and options, orders not to give something, and sentences such as “no known medications”. Stopped, completed and cancelled ones are counted as “earlier” | Newest first |
| Allergies | Active. “No known allergies” and “nobody asked” each as their own sentence | Refuted, entered in error. Inactive and resolved ones are counted as “earlier” | By the risk in the record. The sentences stand above and aren’t part of that order |
| Vital signs, results | Final, amended, corrected. Preliminary with “not final” | Entered in error, cancelled, registered, unknown, another category, or no value, neither its own nor in its parts. A blood pressure has its two values in its parts | Newest first, by the time of the measurement |

Shown with a mark, because hiding them would be worse: a problem or an allergy that nobody confirmed yet (“Not confirmed”), one that came back, one whose record doesn’t say if it’s current, an order on hold, and a value that was corrected. “No known allergies” without a word about who confirmed it is marked “Not clear if it’s confirmed”. It’s green only when it’s active, confirmed, known from a code, and no other record speaks against it.

A status, a kind of value or a kind of date the app doesn’t know is never called missing. It says “not clear” or “no value this app can read”. A value without a date stands beside the latest one, because it could be newer.

**Left out, and still counted.** A record that was left out keeps its date, and the list of those says it. When it could be newer than the value on top, that value isn’t called the latest: “A newer one was left out”. When nobody can tell of which kind it is, the line above the whole panel says so. Of another patient’s record, the app says nothing but the reason.

**An order is claimed only when it’s true.** “Newest first” needs a date in every record, and “most serious first” needs a risk in every record. Otherwise that line isn’t there.

**One observation can hold many values.** The ones the app can read are shown, up to twelve. The rest is counted: “2 parts left out: no value this app can read”.

**Sentences about allergies** are compared with each other and with every named allergy. “None known” beside a peanut allergy gets the note “These records don’t agree”. When the record doesn’t settle the kind, or it’s one the app has no sentence for (`biologic`), the note says “may not agree”. Two sentences that both say “none” never disagree.

**Risk and severity.** “Low risk” and “High risk” are the standard’s own words for `criticality`, from the [R4 value set](https://hl7.org/fhir/R4/valueset-allergy-intolerance-criticality.html). The severity of a reaction (mild, moderate, severe) comes from [another one](https://hl7.org/fhir/R4/valueset-reaction-event-severity.html). Both stand there as the record has them. They can point in different directions, and the app doesn’t weigh one against the other.

**A value is never rounded.** The practice server has values such as 193.57441248970937, and that is what the chart shows. Only zeros at the end are lost, because the browser reads 7.20 and 7.2 as the same number.

A record with a condition the app doesn’t know (`modifierExtension` or `implicitRules`) is left out in every panel, as FHIR asks. A reference range is shown as it stands in the record, when it has the unit of the value. The app doesn’t say if a value is inside it.

The medicines panel is called “Medicine orders”, and one line says: “What was ordered, not what the patient takes.”

## 6. Data

- **Practice server:** the public SMART launcher, FHIR R4. Its patients are made up.
- **The app’s own records:** three made-up patients written by hand in the shape of FHIR R4, with real LOINC and SNOMED CT codes. One has a gap, one has records that disagree, one has a record under the wrong patient.
- **The codes** were looked up on December 31, 2026. LOINC 85354-9, 8480-6, 8462-4, 8867-4, 8310-5, 9279-1 and 29463-7: in the [vital signs profile of FHIR R4](https://hl7.org/fhir/R4/observation-vitalsigns.html). LOINC 2160-0, 2823-3, 98979-8 and 718-7: active in LOINC 2.83 on HL7’s terminology server, tx.fhir.org. LOINC 4548-4: in the clinical tables of the National Library of Medicine. SNOMED CT 44054006, 59621000, 195967001, 396275006, 433144002, 91936005, 91935009, 409137002, 39579001, 716186003, 235595009 and 195662009: in the international edition of July 1, 2026 on tx.fhir.org. Medicines have no code here, only a name.
- **The codes for sentences** were looked up the same day. They stand in `src/records/statements.ts`:

| Where | Codes |
|---|---|
| [Allergy profile of US Core 6.1.0](https://hl7.org/fhir/us/core/STU6.1/StructureDefinition-us-core-allergyintolerance.html) | SNOMED CT 1631000175102 “Patient not asked”, and 716186003 “No known allergy” |
| SNOMED CT, international edition of July 1, 2026, on tx.fhir.org | “No known” for drugs 409137002, food 429625007, environment 428607008, insects 428197003, animals 716220001 and latex 1003774007. The older code for latex, 716184000, is out of use there. The app still reads it. Problems 160245001 and medicines 787481004 |
| [International Patient Summary](https://hl7.org/fhir/uv/ips/STU1.1/CodeSystem-absent-unknown-uv-ips.html) | Its nine codes for “no known” and “no information” |
| [`data-absent-reason` of HL7](https://terminology.hl7.org/7.0.1/CodeSystem-data-absent-reason.html) | `not-asked`, and for “no information” `unknown`, `asked-unknown`, `temp-unknown`, `asked-declined`, `masked` and `error` |

  A record without such a code counts as a sentence only when its whole text is one, such as “NKDA”. Then it says that the app knows it only from the words, and it isn’t green. Other languages aren’t known.
- **A replaced patient record** is known from `active` and from a link of the type `replaced-by`, in the [R4 value set](https://hl7.org/fhir/R4/valueset-link-type.html).
- Reading US Core 6.1.0 shapes. The app doesn’t claim conformance to it.
- Nothing is meant to stay after the tab closes, except the color theme. Until then the tab keeps the sign-in, and after a visit only a note: how it ended, and how the app had been opened. The note holds no pass and no patient. A browser that restores its last session can bring both back.

## 7. Tests

| Layer | Tool | Covers |
|---|---|---|
| Rules | Vitest | Permissions, record checks, the sign-in, errors, paging, words |
| Whole tasks | Playwright against the stand-in server | Both ways in, a refused server, a missing permission, a sign-in that runs out |
| Offline | Playwright with the network off | Every screen on the app’s own records |
| The finished build | Playwright, reading the files | The content policy, the size, and that nothing of the stand-in server is in it |
| What the first review found | Vitest and Playwright | `test/first-review.test.ts` and `e2e/first-review.spec.ts`, one test or more for each finding in the code |
| Accessibility | Playwright with axe | Each view, light and dark |
| The real practice server | Once before each release, with the date in the [release notes](releases/0.1.0.md) | That the launch still works there |

The practice server isn’t part of the GitHub checks. A public server that is down must not turn the repo red.

**How the stand-in server stays out of the public build.** The address of the record server is fixed when the app is built. Only a build in the mode `stand-in` reads another one, from the setting `STAND_IN_SERVER`, and it accepts nothing but this computer. The browser tests make that build themselves (`e2e/stand-in-app.ts`), in a temporary folder outside the repo, and delete it afterwards. `e2e/build.spec.ts` reads every file of the public build and fails if it names the stand-in or this computer.

## 8. What was tried before the screens

On December 31, 2026, with a small page in Chrome and the real practice server:

| Question | Answer | What it changed |
|---|---|---|
| Can a page trade the code for a pass, without a server? | Yes, from `localhost`. From GitHub Pages it can only be tried once the app is online | It stands on the list before publishing |
| Can the package be told to require PKCE? | Yes. It stops when a server doesn’t offer it. Without an address for the sign-in it goes on without one | R2: the app reads the settings first |
| Does it take our own `state`? | Yes. Its own has 16 characters, about 95 bits | R3: 128 bits of our own |
| Does the app still start with the content policy? | Yes. The check for record shapes needs a setting for that, because it builds code at run time otherwise | R20 |
| What comes back for a narrower permission? | The same words that were asked for, also with `?category=…`. The server doesn’t enforce them | R5: the app keeps to them by itself |
| Does it sort? | A `POST` search gives no sign that it did, and the count of all records is missing | R11: the app looks at the dates |
| May the browser read `Retry-After`? | No | R18: 5 seconds, then 20 |
| Where does the link to more records point? | To the server’s own base address, with a query | R10: the path may be the base itself |
| Can the app be opened by itself there? | Yes, at a second address that holds the practice settings | The server list has two entries |

## 9. What a real version would need

- A server that holds the sign-in, so the browser never does.
- An address that it doesn’t share with other pages.
- Registration with each record system, and its own approval.
- A security review by a person who does that for a living, and a privacy review.
- Tests with clinicians, in their own system, on their own screens.
