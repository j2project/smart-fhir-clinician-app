# Defects

What was wrong while version 0.1.0 was built, how it was found, and the test that would catch it now. A defect is listed when it was in code that already passed its tests, or when a check stopped it.

**Open:** none that is serious.

| # | What was wrong | Found by | How bad | Fix | Test that catches it now |
|---|---|---|---|---|---|
| D1 | A server can answer an empty search with a warning, such as “this may not be everything”. The panel said “Nothing on file” | The known-defects list | High | The warning is its own case, with its own words | `test/reader.test.ts`, R7 |
| D2 | The date a problem was written down was shown as “Since”. The two can be years apart | The known-defects list | High | “Since” for the start, “Recorded” for the other | `test/check.test.ts`, dates |
| D3 | A value without a date was put behind the latest one, as if it were older | The known-defects list | Medium | It stands beside the latest one | `test/domain.test.ts`, R11 |
| D4 | “No known medicine allergies” beside an allergy that doesn’t say of which kind: no hint that the two may not agree | The known-defects list | Medium | A third answer beside yes and no: they may not agree | `test/odd-records.test.ts`, R25 |
| D5 | When a server refused one search, the list showed “No” for it, and its headline still said “6 of 6 allowed” | The known-defects list | Medium | One function decides for the headline, the drawing and the word | `e2e/sign-in.spec.ts`, R6 |
| D6 | A computer that slept stops its timers. After two hours the chart still said “Signed in” | The known-defects list | Medium | The clock is read again when somebody comes back to the tab | `e2e/sign-in.spec.ts`, R16 |
| D7 | “Read at 2:26 PM” had no day, so a chart left open overnight could pass for today’s | The known-defects list | Medium | The day stands beside the time | `e2e/flow.spec.ts`, R8 |
| D8 | Reasons for leaving a record out were wrong for unusual records: “It has no value” for a kind of value the app doesn’t read, “It belongs to another panel” for a record without a category | The known-defects list | Medium | Each reason says only what is true for every such record | `test/odd-records.test.ts`, R13 |
| D9 | A record that has a code and no name was called “not named”, and a reaction without a name “no reaction recorded” | The known-defects list | Medium | The code is shown, and it says “No reaction in words” | `test/odd-records.test.ts`, names |
| D10 | A long list from one single day was called “newest first”, although nothing showed how it was sorted. Problems were compared by another date than the one the server sorts by | The known-defects list | Medium | The dates have to prove the order, and it’s the right date | `test/odd-records.test.ts`, R11 |
| D11 | When a list broke off, a screen reader heard “Every panel was read” | The known-defects list | Medium | “Not the whole list”, with the name of the panel | `test/odd-records.test.ts`, R24 |
| D12 | When a server said that it had found more than it sent, the list looked complete | The known-defects list | Medium | Its count is compared with what came | `test/reader.test.ts`, R11 |
| D13 | A record that can’t be used was counted twice when two narrower permissions both brought it, and an entry without a record wasn’t counted at all | The known-defects list | Low | Each counts once | `test/reader.test.ts`, R12 |
| D14 | After the sign-in ran out, the line above the chart said “Signed out” | The known-defects list | Low | It says that it ran out | `e2e/sign-in.spec.ts`, R16 |
| D15 | Ninety short reactions became one endless line, and hidden signs in a permission could turn our own sentence around | The known-defects list | Low | Text is cleaned and cut after it’s joined | `test/odd-records.test.ts`, joined text |
| D16 | Each choice in the demo controls rebuilt them, and the keyboard lost its place | A browser test | Medium | The controls stay, only the chart is new | `e2e/flow.spec.ts`, R24 |
| D17 | With text at twice the size on a phone, the fixed patient banner covered what somebody wanted to press, and the list of permissions was wider than the screen | A browser test | Medium | The banner scrolls away there, and the list stacks | `e2e/flow.spec.ts`, text at twice the size |
| D18 | A name of 300 letters without a space pushed the chart sideways | A browser test | Low | Long words break | `e2e/flow.spec.ts`, long name |
| D19 | “Vital signs: not allowed” and “Results: allowed” both named `patient/Observation.rs`, which looked like a contradiction | Looking at the pictures | Medium | The category stands beside the permission | `e2e/flow.spec.ts`, R6 |
| D20 | “Not allowed” had the drawing that usually means accessibility | Looking at the pictures | Low | A stop sign and a cross | None. It’s a matter of reading |
| D21 | In the browser tests, one test took over the server settings of the test before it | A browser test | Low | The server is reset before every test | Every test in `e2e/sign-in.spec.ts` |
| D22 | A blood pressure with many decimals was cut inside a number at the end of the line, so 71.89917020752387 looked like two numbers | The practice server’s own records | Medium | A line ends after the slash, and a long number gets the whole line | `e2e/sign-in.spec.ts`, R15 |
| D23 | The choice in the demo controls was cut off at the end, also in the picture for the README | Looking at the pictures | Low | Shorter choices | `e2e/flow.spec.ts`, every choice |
