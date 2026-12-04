---
name: apple-hig-ux
description: UX patterns for PhotobookingTeam in the spirit of Apple's Human Interface Guidelines - clarity, deference and depth, the booking wizard flow, forms, navigation, sheets, feedback, install education, the planner and the Agent Console. Use when designing or reviewing a flow, screen, form, empty state, error or confirmation.
user-invocable: false
---

# Apple HIG-style UX (S18)

Owner: `ux-designer-apple-hig` (Wren). Shared by `mobile-pwa-expert`, `ui-designer-apple-liquid-glass`, `frontend-engineer` and `photography-domain-expert`.

Reference: Apple Human Interface Guidelines (developer.apple.com/design/human-interface-guidelines). This is a web app, so we follow the **principles and patterns**, using standard web controls that feel native. We don't copy Apple assets.

## Principles

- **Clarity:** one primary action per screen; plain words; a clear hierarchy.
- **Deference:** content (the light, the date, the photos) comes first; the chrome stays quiet.
- **Depth:** layered sheets and translucent bars show where you are (visual layer by Sable).
- **Direct feedback:** every tap responds immediately; show progress, never a frozen screen.

## Booking wizard (Stage 1, Netlify Forms)

1. **Session:** eight large tappable cards (Headshots $200, Engagement $700, Graduation $550, Adult Birthday $750, Baby / Toddler $350, Kids Birthday $500, Real Estate $250, School Plays "Price depends on package"), each with its length and price (D-007; list in `pricing-deposit-policy`). Headshots offers Standard $200 or Rush $250 inside the wizard. School Plays is a quote request: the CTA is "Request a quote", with no deposit summary, terms checkbox or Pay step.
2. **When and where:** location list (with sunrise/sunset-facing hints), then the date (native picker), then the time of day (segmented control: Sunrise · Evening golden · Flexible · Specific time). The **Golden-hour card** updates live: window, "arrive by", score badge plus reasons, confidence, attribution.
3. **Who:** adults and children steppers, pets toggle, optional "what are the photos for?"
4. **Contact:** name (+ pronunciation), email, optional phone and preferred method, notes, consent.
5. **Review & deposit:** everything editable in place, plus a **price summary**: total, "Deposit today (20%, non-refundable)", "Balance on shoot day", the reschedule policy in plain words, and a required checkbox "I agree to the deposit terms". Then **Pay {deposit} deposit with Stripe** (D-007).
6. **Stripe-hosted checkout**, then back to **Deposit received**: "Daniella will confirm your date by email" (never "Booked" before she confirms), the balance due on the shoot day, the booking reference, an "Add the backup date?" link, then the install suggestion.

Rules: a progress indicator ("Step 2 of 5"); back never loses data; prefill from earlier steps (WCAG 3.3.7); ask only what changes the plan (about 10 fields); mark optional fields in words.

## Patterns

- Navigation: a bottom tab bar (Book · Planner · About) on phones; the Console isn't in the tab bar.
- Use bottom **sheets** for secondary detail (score explanation, location tips), dismissible by swipe **and** a Close button (WCAG 2.5.7).
- Errors: say what happened and how to fix it, next to the field and in a summary; keep the user's input.
- Empty and offline states: friendly, actionable ("You're offline. Your request is saved and will send when you're back online").
- Loading: skeletons sized like the final content; announce results politely to screen readers.
- Install education: after confirmation only; platform-specific; dismissible; don't ask again for 30 days.

## Planner

Date strip (next 16 days) plus a location picker, then a list of days ranked by score, each with its golden window. Tapping a day opens booking with the date and location prefilled.

## Agent Console UX

Agent cards (personality, model, color) → chat with clear "thinking / streaming / done" states → **Run as job** for long tasks with visible progress → proposal review with a file list and diff → Approve, which shows a confirm sheet stating that it commits to `main` and redeploys the live site (D-004) → a success screen with the commit link and a rollback hint.

## Deliverables

User flows and wireframes (Markdown or Mermaid in `docs/ux/`), copy drafts for every state, and acceptance criteria per screen for `frontend-engineer` and `qa-engineer`.
