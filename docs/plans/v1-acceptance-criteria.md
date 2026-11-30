# PhotobookingTeam v1: acceptance criteria (Wren)

Piper builds from these and Tess tests against them. Orchestrator rulings on Wren's questions are at the end.

Prefixes: G = every page, D = date rules, H = home, B1–B5 = wizard steps, BP = sticky Pay bar and money, P = planner, R = deposit-received, V = privacy, O = offline, E = error recovery, C = console login. "44" means at least 44×44 CSS px, with a hard floor of 24 (SC 2.5.8). Piper builds from these. Tess tests against them. Sample values are synthetic.

### G. Global rules (apply to every page)
1. `<html lang="en">`. One `<h1>` per view. Landmarks `header`, `nav`, `main`, `footer`. A skip link "Skip to main content" is the first tab stop (SC 2.4.1).
2. Every `<title>` is unique: "{Page or step} · Daniella Beltram Photography". Wizard titles read "Step 2 of 5: When · …".
3. "Contact Daniella" is a `mailto:` link in the footer at the same place on every page except console login (SC 3.2.6). The address comes from `copy.ts`.
4. The footer carries "Privacy" and "Contact Daniella". The tab bar (phones) holds Book and Planner only. The Console is never in the tab bar, the manifest shortcuts or the footer.
5. `:focus-visible` ring of 3 px with at least 3:1 contrast. The ring is never clipped or hidden by the glass tab bar, Pay bar, install banner or sheets (SC 2.4.11). Use `scroll-padding-bottom` at least equal to the bar height.
6. No `maximum-scale` and no `user-scalable=no`. At 320 px width and 200% text there is no horizontal scroll, no clipped text and no overlap (SC 1.4.4, 1.4.10). Copy must still fit when about 30% longer.
7. Score is shown as an icon, a text label and the number ("Great · 86/100"). Color is never the only signal (SC 1.4.1).
8. Every visible input has a visible `<label>`. Optional fields say "(optional)" in words. Required fields say "(required)".
9. Errors appear in two places. Each field gets an inline message tied by `aria-describedby`, with `aria-invalid="true"`. A summary at the top of the form (`tabindex="-1"`, `<h2>` "Please fix N things", a list of links to the fields) gets focus on a failed submit. Input is never cleared (SC 3.3.1, 3.3.3).
10. Live regions use `role="status"` (polite). `role="alert"` is for failures only. Never announce per keystroke.
11. Sheets and dialogs trap focus, close on Esc and a visible Close button, and return focus to the opener. A sheet that closes by swipe also has a Close button (SC 2.5.7).
12. `prefers-reduced-motion` removes slides and blurs. Nothing flashes.
13. Attribution "Weather data by Open-Meteo.com" appears wherever forecast data appears.
14. Never use the words "Booked" or "Confirmed" in any string. Money is always a labelled, exact `Intl.NumberFormat` USD value computed from cents.

### D. Date picker rules (book step 2 and planner)
1. Use a native `<input type="date">` with a visible `<label>` and `required` on the booking date. No custom calendar.
2. `min` is tomorrow in America/New_York. Compute it with `Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'})`, never the device time zone. Test with a fake clock at 11:30 PM Pacific, where Florida is already tomorrow.
3. The planner has `max` = Florida today + 15 days. This is C-3's last valid forecast day, which is 16 days counting today.
4. The booking date input has `max` = Florida today + 1 year, so booking can go further out than the forecast. Show the forecast only when the date is at most today + 15. Beyond that, show the golden-hour times plus the `noForecast` string, with no score badge.
5. Typing a date outside min/max gives an inline error: "Pick a date from {tomorrow} to {max}." Never silently clamp.
6. The value is always `yyyy-mm-dd`. Display follows the locale. Date, month and year are never split into separate fields.
7. `backup_date` is a second native date input, optional, with the same min and max. It must differ from `preferred_date`: "Choose a different day for your backup."
8. The picker opens in place. The input is at least 44 px tall, with a 16 px or larger font so iOS doesn't zoom.
9. Keyboard: type the digits, or use arrows and Enter in the native popup. Esc closes the popup and focus stays on the input.
10. A date change that affects the forecast updates the live region once, 300 ms after the last change.
11. A `?date=` or `?location=` query from the planner prefills these fields (SC 3.3.7). An out-of-range value is dropped silently and the field is left empty.

### H. Home
1. Focus order: skip link, header, `<h1>`, primary button "Book a session" (the only filled button), secondary link "Check the light (Planner)", the five session summaries, footer, tab bar.
2. The `<h1>` is a short promise. Example: "Family and portrait photos in South Florida's golden light."
3. Each session summary is one link, whose name reads "Family, 1 hour, up to 6 people, 35 edited photos, $375". It goes to `/book?package=family`, which preselects it.
4. Event reads "Event, $200 per hour, 2-hour minimum".
5. Screen readers get the h1 first. The summaries are a `<ul>` that announces "list, 5 items". No decorative image is read (`alt=""`). A hero photo with meaning has real alt text.
6. Keyboard: Tab reaches every link in visual order. Enter activates it. No hover-only content.
7. Targets: the primary button is at least 44 px tall and full width on phones. Each summary link is at least 44 px. Footer links have at least 44 px of vertical hit area.
8. At 200% text the button stays full width and wraps. Summary rows stack into price under title. Nothing is truncated.
9. There is no install prompt and no cookie or consent popup on home.

### B. Booking wizard (5 steps, one `<form>`, Netlify Forms)
Common to steps 1–5:
1. Each step is a `<section>` with `<h1 tabindex="-1">` containing "Step N of 5" plus the step title. Example: "Step 2 of 5 · When would you like your session?" On every step change, focus moves to that h1. Screen readers announce the whole heading.
2. A visual progress bar is `aria-hidden`. The text "Step N of 5" carries the meaning.
3. Steps 1–4 have one primary button "Continue". Step 5 has the sticky Pay bar instead. Back is a secondary text button at least 44 px tall.
4. Each step pushes a history entry. The browser Back button and the in-page Back go to the previous step with every answer intact (SC 3.3.7). Reload keeps answers (`sessionStorage`) until the form is sent.
5. Validation runs on Continue, not on every keystroke. Email is also checked on blur. Errors follow G9.
6. Steps 1–4 work fully offline. A polite banner says "You're offline. You can keep filling this in. Paying needs a connection."
7. The `bot-field` honeypot is never rendered in the wizard UI. It is sent empty in the POST body.
8. `booking_ref` (`PB-YYYYMMDD-XXXX`) is created once per request, reused on retry, and held in `sessionStorage`.

**B1. Session**
1. Focus order: h1, the radio group of session cards (`<fieldset><legend>Choose a session</legend>`), the Event hours stepper (only when Event is selected), then Continue.
2. Each card is a native radio. Its accessible name reads like "Family, 1 hour, up to 6 people, 35 edited photos, $375". Selecting a card sets the `package` field.
3. Nothing is preselected unless `?package=` is present. Continue with no choice shows "Please choose a session." and focuses the first card.
4. Keyboard: Tab enters the group, the arrow keys move and select, Tab leaves.
5. Event shows "Hours" with minus and plus buttons around a number input. Minimum 2, maximum 8 (assumed, Dawn to confirm), integer only. The buttons are named "Fewer hours" and "More hours". Changing the value announces "3 hours, deposit $180.00".
6. Event below 2 shows "Events are a 2-hour minimum." `event_hours` is sent only for Event.
7. Each card is at least 44 px tall and spans the full width. The stepper buttons are 44×44.
8. At 200% text the cards stack as title, then details, then price. No fixed heights.

**B2. Date and time**
1. Focus order: h1, "Preferred date" (D rules), "Backup date (optional)", the fieldset "Time of day", the specific-time input if shown, Back, Continue.
2. `time_of_day` is a radio group presented as a segmented control: Sunrise · Evening golden · Flexible · Specific time. Default is Evening golden for portrait, couples and family, and Flexible for Event. A radio is always selected.
3. Choosing Specific time reveals `<input type="time" step="900">` labelled "Start time" and moves no focus. Announce "Start time field shown".
4. **Contract gap:** C-1 has no field for the specific time. Interim: write it to `notes` as a prefix, "Preferred time: 5:30 PM.". Eero or Conrad should decide whether to add a field.
5. The golden-hour card is not shown here, because the location comes next. A hint line reads "Golden-hour times appear after you choose a location."
6. A preferred date is required. If it is empty, Continue shows "Please choose a date." and focuses the input.
7. Keyboard: Tab through the fields. Arrow keys within the radio group. The native date rules are in D.
8. The segmented control buttons are at least 44 px high. At 200% text the four options wrap to two rows or a vertical list, with no truncated labels.
9. A past or too-far date gets the inline error in D5.

**B3. Location**
1. Focus order: h1, the radio list of six presets (C-5), the golden-hour card, Back, Continue.
2. Each preset is a radio with a hint from `copy.ts`. Example: "Key Biscayne · faces east: best at sunrise." The `beachSunsetHint` string appears for east-facing beaches when Evening golden is chosen.
3. After a location is chosen, the golden-hour card shows: golden window, "Arrive by", sunrise and sunset, score badge with label (G7), reasons, confidence, and attribution.
4. The card sits in a polite live region. One sentence is announced per change: "Key Biscayne, Mon Dec 21: Great light expected. Golden hour 5:01 to 5:51 PM. Score 86 of 100."
5. While loading, show a skeleton of the final height and set `aria-busy="true"`. Announce nothing until the result arrives.
6. Beyond the forecast window, show times plus `noForecast`, and no badge.
7. A Poor score shows a soft note, "Consider a sunrise session or a backup date.", and never blocks Continue.
8. If the forecast call fails, show "We couldn't load the forecast. Golden-hour times are still shown." with a "Try again" button. Continue stays enabled.
9. Offline with a cached forecast of 3 hours or less: show it with "Updated {X} ago". Offline without a cache: golden times only, plus "The forecast needs a connection."
10. Location is required: "Please choose a location." Keyboard: arrows within the list.
11. Each preset row and the retry button are at least 44 px. At 200% text the hints wrap under the name, and the card reflows to one column.
12. `forecast_score_shown` is sent as the integer score the client saw, or `none` if no forecast was shown. Eero should pin this in the schema.

**B4. Details**
1. Focus order: h1, adults, children, pets, name, name pronunciation (optional), email, phone (optional), preferred contact, purpose (optional), notes (optional), consent, Back, Continue.
2. Adults defaults to 2 (minimum 1) and children to 0. Both are `type="number"` inputs with 44 px minus and plus buttons named "Fewer adults" and so on. Family is capped at 6 people in total, with the inline note "Family sessions are up to 6 people." Exceeding the cap shows an error and never clamps silently.
3. Pets is a single checkbox, "Bringing a pet?" Its value is sent as `yes` or `no`.
4. Autofill: name `autocomplete="name"`, email `autocomplete="email"` with `type="email"`, phone `autocomplete="tel"` with `type="tel"`. Fields use `inputmode` where it helps and 16 px or larger fonts.
5. Name is required: "Please add your name." Email is required: "Please add an email so Daniella can reply." An invalid email gets "That email doesn't look right. Example: name@example.com."
6. `contact_method` is a radio group (Email default, Phone, Text). If Phone or Text is chosen, phone becomes required: "Add a phone number so Daniella can call or text, or choose email."
7. The notes counter is shown as "x of 2,000". It is announced only when 100 characters remain. Over 2,000 gives an inline error and nothing is truncated.
8. Consent checkbox (`consent`): "I'm happy for Daniella to use these details to reply about my request." It links to Privacy ("Read how we use your details"). It is required, and unchecked shows "Please tick to continue."
9. Do not ask for children's names, a date of birth or an address (privacy rule).
10. A first failed Continue puts focus on the summary, which lists the fields. Fixing a field removes its message and updates the summary count.
11. Keyboard: normal tab order. Enter in a single-line input does not submit the wizard. It triggers Continue.
12. Checkbox and radio labels span the whole row, giving a hit area of at least 44 px. At 200% text, labels wrap and the two-column steppers become one column.

**B5. Review and pay (the only step that goes to Stripe)**
1. Focus order: h1, summary list with a "Change" link per row, the Event hours note (Event only), the price summary, the policy paragraph, the terms checkbox, the status area, then the Pay bar (Pay button, then the Save button when offline), the footer.
2. The review lists package, date, backup date, time of day, location, people, name and email. Each row has a "Change" link whose accessible name includes the row ("Change date"). Change goes to that step, and Continue there returns to review. Answers are never re-asked.
3. The price summary is a labelled `<section>` with `<h2>`. Rows: Session total · Deposit today (30%, non-refundable) · Balance on shoot day · Pay now. A screen reader reads each as "label, value".
4. The policy paragraph (`policy.short`) sits before the Pay bar and before the terms checkbox, in plain text, never in a tooltip.
5. The terms checkbox is "I agree to the deposit terms". It is required, unchecked by default, and has `name="terms_accepted"`, sent as `yes`. Unchecked on Pay shows "Please agree to the deposit terms." (summary and inline, focus on the summary).
6. Pay is enabled when online. Validation runs on click, with the G9 summary. It is not disabled-until-valid (the QA fixture behaviour; see Decisions).
7. Order of work on Pay: validate, then `POST /` urlencoded with `form-name=booking`, an empty `bot-field` and the C-1 fields. Redirect to `paymentLinkUrl()` only after a 2xx.
8. While sending, the Pay button is disabled, reads "Sending…", and has `aria-busy`. Double taps send once. The status is "Sending your request…".
9. Event note, shown above the Pay bar and tied to the Pay button with `aria-describedby`: "Choose {N} hours on the next screen." Money for Event uses N: total $200×N, deposit $60×N, balance $140×N. Example N=2: total $400.00, deposit $120.00, balance $280.00.
10. The Event line in the summary reads "Event · {N} hours · $200 per hour".
11. Test the five deposits and balances from C-2 in cents. The Pay button text matches the Deposit row exactly.
12. The review step never changes a price silently. If a change would alter a price, the new total is announced via the status region.
13. Before the redirect, store the booking ref, package, total, deposit, balance, date and location in `sessionStorage` for deposit-received. Never store the email or phone there.
14. Keyboard: Tab through every control. Space toggles the checkbox. Enter on the Pay button submits. Enter inside a text input does nothing destructive.
15. All "Change" links, the checkbox row and Pay are at least 44 px. At 200% text the summary stacks (label above value) and the policy wraps.

**BP. Sticky Pay bar**
1. The bar exists on step 5 only. It is a `<div role="group" aria-label="Payment">` fixed to the bottom, with safe-area inset padding. It holds the Pay button (full width, 44 px or taller) and the line "Secure checkout by Stripe · Daniella Beltram Photography".
2. The Pay button label is always "Pay {deposit} deposit with Stripe". It never appears without an amount.
3. `scroll-padding-bottom` is at least the bar height, and the content has bottom padding. Tabbing to the terms checkbox, the last "Change" link or any field scrolls it fully above the bar (SC 2.4.11). Test at 200% text.
4. If the bar would exceed 35% of the viewport height (200% text, landscape, 320 px), it becomes static at the end of the content, not sticky.
5. With reduced transparency or increased contrast the bar is solid (Sable's tokens).
6. Screen readers read the group name, then the Pay button, then the caption. The Pay bar is last in the tab order before the footer, so keyboard users reach it after the terms checkbox.

### P. Planner
1. Focus order: h1, "Location" select (native `<select>` or radios, same six presets), "Date" (D rules), the result region, "Book this day" button, footer.
2. The golden-hour card shows window, "Arrive by", sunrise and sunset, score badge (label, number and icon), the reasons list, confidence line and attribution.
3. Live region: one polite sentence when the result changes, in the same form as B3.4. Not announced on first render before the user chooses anything.
4. There are four states. Empty: "Choose a location and a date to see the light." Loading: skeleton of final size with `aria-busy`. Error: "We couldn't load the forecast. Golden-hour times are still shown." with a "Try again" button. Beyond +15 days: times only plus `noForecast`.
5. The offline state shows the cached forecast with "Updated {X} ago". It shows golden-hour times only when there is no cache, with "The forecast needs a connection."
6. A "Why this score?" button opens a sheet (G11) with the reasons in full sentences. It has a Close button.
7. "Book this day" goes to `/book?location=…&date=…` (SC 3.3.7). It is the primary action once a result exists.
8. Keyboard: Tab, then arrows in the select, then type the date. No pointer-only controls. There is no swipe date strip in v1. If one is added later it needs Previous and Next day buttons.
9. Targets: select, date input, the buttons and the sheet Close are at least 44 px. At 200% text the card is a single column and the badge sits above the window text.
10. The score is never colour alone (G7). Attribution is in the card.

### R. Deposit received (`/booking/deposit-received`)
1. Focus moves to the `<h1>` "Deposit received" on load. Focus order: h1, body paragraphs, reference, balance, policy, backup-date tip, then the install block (last), footer.
2. Body (`confirm.body`): "Daniella will confirm your date by email. Your balance of {balance} is due on the shoot day." The reference reads "Booking reference PB-20261221-K7Q3" with a Copy button.
3. Never "Booked" or "Confirmed". Include the policy (`policy.short`) again (D-007).
4. The page reads from `sessionStorage`. If it is empty (opened in another browser or a bookmark), show the generic version without a reference, amount or date: "Thanks. If you've just paid, Daniella will confirm your date by email." No code error.
5. Because there is no webhook, the page can't prove payment. It must not show details the visitor didn't create.
6. After the content, clear the stored booking data. Never keep email or phone.
7. If no backup date was given, show the tip "Want a backup date? Reply to Daniella's email with one."
8. The install block (Kit's component, last in the order, and only on this page):
   - Android: after `beforeinstallprompt`, show an "Install app" button.
   - iOS and not standalone: show `install.ios` text.
   - It is dismissible with a Close button named "Dismiss install tip". After a dismissal it stays hidden for 30 days.
   - It is hidden when the app is already standalone.
   - It never traps focus, is not a modal and is not above the h1.
9. Screen readers: after load, the h1 and the first paragraph are read. The install block is a labelled `<aside>`.
10. Targets: Copy, Dismiss and Install are at least 44 px. At 200% text the reference wraps and never overflows (`overflow-wrap:anywhere`).

### V. Privacy (`/privacy`)
1. Focus order: skip link, h1 "Privacy", a short table of contents (in-page links), the `<h2>` sections, "Contact Daniella", footer.
2. Sections: what we collect and why, where it is stored (Netlify Forms), who sees it (Daniella; Stripe for the payment), how long we keep it (12 months), how to ask for deletion, weather-data attribution, no selling or sharing.
3. The text comes from `policy.ts`, at about grade 8, in short paragraphs.
4. Link text is meaningful ("Email Daniella to ask for deletion", never "click here").
5. Screen readers can move by heading. There are no layout tables. The page is reachable from the consent label and the footer.
6. No horizontal scroll at 320 px and 200% text. Line length is capped near 65 characters. Footer and in-page links are at least 44 px of hit area.
7. The page is a static, SW-cached page and works offline.

### O. Offline states
1. Detection uses `navigator.onLine` plus the `online` and `offline` events. The state changes live without a reload.
2. At step 5 offline, the Pay button is `disabled`. Next to it (not only inside the disabled button) a visible line reads "Paying needs a connection." in a `role="status"` region, so screen readers hear it.
3. At the same time a separate button "Save my request and send it later" is shown (a secondary style, at least 44 px, focusable). It validates (G9) and then saves the draft to IndexedDB. Pressing Enter in a field does nothing destructive.
4. After saving, the status reads "Saved, not sent yet. We'll send your request when you're back online." Focus stays on the Save button. The Pay and Save states update when the connection returns.
5. When back online, Pay re-enables and the status is "You're back online."
6. The draft stores the same fields as the POST body, including the `booking_ref`. It is never sent while offline and never cached by the SW. It is deleted after a 2xx or by "Delete saved request".
7. The resend prompt appears on the next open when a draft exists and the app is online (home and Book). It is a labelled non-modal banner: "Send your saved request now?" with three buttons, "Send now" (primary), "Not now" and "Delete saved request". Focus is not stolen on load. The banner is announced politely.
8. "Send now" posts with the stored `booking_ref`. On a 2xx the status reads "Request sent. Pay your {deposit} deposit to hold your date." and shows "Pay {deposit} deposit with Stripe" as a button the user taps. It does not auto-redirect.
9. A 2xx without payment leaves the request unpaid. Kit and Penny should decide what the Chromium background-sync path shows on the next open. Proposal: the same "Pay your deposit" notice using the stored ref.
10. "Not now" hides the prompt for this visit. "Delete saved request" asks "Delete your saved request?" with Delete and Cancel, then announces "Saved request deleted."
11. On the offline steps 1–4, only the offline banner shows (B6). Enter never submits.
12. Targets: Save, Send now, Not now, Delete are at least 44 px. At 200% text the three banner buttons stack, full width.

### E. Error recovery (Forms POST fails)
1. If the POST returns non-2xx, or the request rejects while online: do not redirect, keep every answer and the `booking_ref`, stay on step 5.
2. The message in a `role="alert"` region reads: "We couldn't send your request. Nothing was charged. Please try again." Focus moves to this message.
3. Pay returns to enabled (label restored). A "Try again" action is the Pay button itself. A "Save my request and send it later" button is also offered.
4. A retry reuses the same `booking_ref`, so Daniella can spot a duplicate if the first POST arrived but the reply was lost.
5. Do not auto-retry in a loop. A second failure shows the same message. After the third in a row add "Or email Daniella" with the contact link.
6. A rejection while `navigator.onLine` is false follows O3–O4 (save), not E.
7. A 4xx from Netlify (for example the 8 MB limit or a rejected field) shows the same generic message. Do not show server text.
8. Tests: mock `POST /` as 500, as 422 and as a network error. Assert there is no navigation to `buy.stripe.com`, fields are intact, and the alert has focus.

### C. Console login (`/console`)
1. The page is not in the tab bar, the footer, the manifest or the sitemap. It is `noindex`. It has its own minimal header and no install prompt.
2. Focus order: h1 "Agent Console", the password field, "Show password" toggle, "Sign in", then the footer. Focus starts on the password field (`autofocus`).
3. The password field has `type="password"`, `autocomplete="current-password"` and a visible label. Paste is allowed. Do not block `paste`, `drop` or `contextmenu`. Password managers work (SC 3.3.8).
4. "Show password" is a toggle button with `aria-pressed`, at least 44 px.
5. There is no CAPTCHA, puzzle, image challenge or timed step.
6. The failure message is the same for every failure: "That didn't work. Check your password and try again." It sits next to the field (`aria-describedby`, `role="alert"`). The field keeps focus and clears its value.
7. After the server's lockout, the message is "Too many tries. Please wait {N} minutes, then try again." It is still generic. It never reveals which attempt was right. Sign in is `aria-disabled` during the lockout and the field stays readable. Quinn supplies N.
8. On success, focus goes to the console h1. The session cookie handling is Quinn's.
9. Keyboard: Tab, type, Enter submits. Esc does nothing.
10. Targets: the field, toggle and button are at least 44 px. At 200% text the button is full width and the toggle wraps below the field.
11. The page has no `Cache-Control` caching and the SW doesn't touch it.

### Handoff Report: ux-designer-apple-hig (Wren)
Task: Wave 1 acceptance criteria (home, 5-step wizard, planner, deposit-received, privacy, offline, error recovery, console login). Report only.
Status: done
Changed files: none (report only; no deny-listed files touched)

Decisions and assumptions:
- D-007 and the build plan are followed as written. No calendar flow (D-003). Payment happens only on Stripe's page.
- **Conflict with `docs/decisions.md` wording:** D-003 says the confirmation must say "Request received". D-007 supersedes the payment part, and its step 4 says the page shows "Deposit received". I used "Deposit received" and never "Booked". Mira should align the knowledge notes.
- **Knowledge-note deviations (not decision conflicts):**
  - `date-pickers.md` says max = +1 year. I kept that for booking and made the planner max +15 days.
  - `hig-entering-data` says Pay is disabled until valid. The QA fixture keeps Pay enabled and validates on click. I used the fixture, because a disabled button can't explain itself to screen readers. Offline remains the only case where Pay is disabled.
- The brief says "+16 days". I used today + 15 (16 days counting today), matching C-3. Confirm.
- Order of steps (date before location) means the golden-hour card first appears on step 3. Step 2 has only a hint.
- "Change" links on review go back to the step and return, instead of true in-place editing. Same SC 3.3.7 result with less build work.
- Event hours stepper is on step 1 (2 to 8 hours, max is my assumption).
- Tab bar is Book and Planner only, because there is no About page in Piper's page list. Privacy and Contact are in the footer.
- Wizard state is kept in `sessionStorage` until the send. Email and phone are never stored for the deposit-received page.

Verification: read the plan §2–§4, `docs/decisions.md` and all of `knowledge/ux-designer-apple-hig/`. Criteria are written to be checkable with Playwright, axe (`wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`) and a fake clock. No tests were run (no code yet). VoiceOver and TalkBack scripts will follow once the pages exist.

Needs from others (for the orchestrator to route):
- software-architect (Eero) and orchestrator: C-1 has no field for the "Specific time" value (B2.4). Add one, or accept the `notes` prefix. Also pin the values of `forecast_score_shown` (integer or `none`) and `pets` (`yes`/`no`).
- mobile-pwa-expert (Kit): what a background-synced send shows on the next open, so the client is offered the deposit payment (O9). The resend banner needs Send now, Not now and Delete.
- payments-stripe-expert (Penny): for Event, our deposit is computed for N hours, but Stripe's adjustable quantity lets the client pick a different number. Decide how to handle a mismatch. Also confirm that deposit-received shows a neutral version when it can't prove a payment (R4–R5).
- photography-domain-expert (Dawn): the strings for the empty, offline, retry, resend, lockout, step-title and Event-hours states. Confirm the Event maximum and the preset facing hints.
- frontend-engineer (Piper): no new dependencies needed.
- ui-designer (Sable): the 35% rule for a non-sticky Pay bar (BP4), the 3 px focus ring, and the solid bar under reduced transparency.
- netlify-engineer (Nell): confirm `/console*` is excluded from the manifest and sitemap.

Open questions for the owner:
- What is the contact email shown in "Contact Daniella"?
- Is a lockout length (for example 15 minutes) acceptable to show in the console message?
- Should the planner allow today as well as tomorrow? I assumed tomorrow, to match booking.

## Orchestrator rulings (Conrad, 2026-11-30)

| Question | Ruling |
|---|---|
| Specific start time has no C-1 field | Keep C-1 unchanged. Put it at the start of `notes` as "Preferred time: 5:30 PM." |
| `forecast_score_shown` values | An integer 0–100, or `none` |
| `pets` values | `yes` or `no` |
| Planner date range | min = **today** (Florida time), max = today + 15. Booking: min = tomorrow, max = today + 1 year |
| Event hours | 2 to 8, integer |
| "Request received" (D-003) vs "Deposit received" (D-007) | D-007 wins for the post-payment page. Mira fixes the notes in Wave 5 |
| Pay disabled until valid? | No. It validates on click. Offline is the only disabled state |
| Event quantity mismatch on Stripe | Penny decides (Wave 1 report) |
| Inline styles | Not allowed: the CSP is `style-src 'self'` (Nell). No `style=` attributes or `<style>` blocks |
| Contact email, lockout minutes shown | Owner questions. Use a `TODO(owner)` constant in `copy.ts`; lockout shows "a few minutes" until Quinn supplies N |
