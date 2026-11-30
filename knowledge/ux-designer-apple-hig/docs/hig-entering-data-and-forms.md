# Apple HIG: Entering data (booking forms)

Source: https://developer.apple.com/design/human-interface-guidelines/entering-data (read 2026-11-30)

Quoted best practices, with how the booking wizard applies each:

| HIG | Our booking form |
|---|---|
| **Get information from the system whenever possible.** Don't ask for what you can gather automatically (settings, or with permission: location, calendar). | `autocomplete="name"`, `"email"`, `"tel"`; "Use my location" only for a custom spot, with permission |
| **Be clear about the data you need.** Use a prompt or label ("Email"); **prefill reasonable defaults** to minimize decisions. | Visible labels; 2 adults by default; date defaults to the planner's chosen day |
| **Use a secure text-entry field when appropriate.** | Console password only (allow paste and password managers, WCAG 3.3.8) |
| **When possible, offer choices instead of requiring text entry** (picker, menu, selection). | Session cards, location list, time-of-day segmented control, steppers |
| **Dynamically validate field values.** Check as soon as values are entered, and use formatters (numbers, currency). | Email checked on blur; prices formatted as currency; Family capped at 6 people inline |
| **Make sure people understand that they must provide the required data before they can proceed.** For example, enable Next/Continue only after the required fields are filled. | "Pay deposit" enabled only with a valid email and the terms checkbox checked; the reason is shown in text |

Pair with WCAG 2.2 (W3C "What's new in 2.2"): **3.3.7 Redundant Entry** (don't ask for the same information twice), **3.3.8 Accessible Authentication**, **2.5.8 Target Size (Minimum)** 24×24, **2.4.11 Focus Not Obscured**, **2.5.7 Dragging Movements** (a button alternative to every drag), **3.2.6 Consistent Help** (Contact in the same place on every page).
