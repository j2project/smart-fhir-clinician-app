# Design decisions: SMART on FHIR Clinician App

Choices about the screens, December 31, 2026. Nobody outside has tried them yet, so they can still change. Choices about how it’s built are in the [decision records](adr/README.md).

| # | Decision | Turned down | Why | What it gives up |
|---|---|---|---|---|
| 1 | “Not allowed to look” is its own kind of panel, with its own words and drawing | An empty panel with a small note | An empty medicine list reads as “takes nothing” | The screen looks less finished when permissions are missing |
| 2 | The list “Asked and allowed” always stands beside the chart. On a phone it’s one line that names what is missing, and one tap opens it | A settings page. A list that opens only when something is missing | People look for the reason when they see the gap, not later. And a full list shows what “everything” means | It takes space on a laptop |
| 3 | Permissions are named by what they show: “Medicine orders”, with the technical name behind it | Only `patient/MedicationRequest.rs` | A clinician and an engineer both have to read it | Two names for one thing |
| 4 | The patient’s name, birth date and record number stay at the top while the page scrolls | A header that scrolls away | The wrong patient is the worst mistake here | One line less for the chart. With very large text on a small screen it would cover the chart, so it scrolls away there |
| 5 | Allergies come first, also when there are none on file | Problems first, as in many charts | It’s the panel where a missing permission can hurt | Clinicians used to another order have to look twice |
| 6 | After the sign-in runs out, the records stay on screen with the time they were read | A blank page | Somebody may be in the middle of reading | The screen can show something that has changed since. The time says so |
| 7 | A line at the top says “Practice server” or “The app’s own records” | Only a note in the README | Visitors open the demo, not the README | A line that never goes away |
| 8 | Numbers only, no arrows for better or worse | Trend arrows | The app doesn’t know what is better for this patient | A slower first look. The charts are another project |
| 9 | The latest value of each kind comes first, and the older ones are one click away | One long list by date | The newest potassium matters more than the third newest pulse | Someone who wants the course over time has to open the list |
| 10 | A missing permission for allergies has the color for “stopped”. The others have the color for “look closer” | One color for all | Of the five, it’s the gap that can hurt fastest | Two colors for one kind of message. The words are the same |
| 11 | The demo controls stand above the chart, in a band of their own | Controls inside the chart | Nobody should take them for a part of a clinical screen | The chart starts lower |
