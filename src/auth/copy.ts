// Client account copy (phase 1, contract P1). Owner: photography-domain-expert (Dawn).
// Deny-listed for console proposals: changes only through a human-reviewed commit.
// Plain TypeScript, no imports, so it compiles under both tsconfigs.
// Tone: grade 8, plain words, "Sign in" is the verb. Never "Booked" or "Confirmed" about a session.
// Placeholders in {braces} are filled by code: {email}, {minLength}, {privacyLink}, {privacyEmail}, {deletionDays}, {name},
// {maxLength}. {name} is the client's own profile name: always inserted as text (inside <bdi>), never as HTML.
// No console strings here. The Google strings (google: below) follow Google's allowed button label "Continue with Google"
// (Unverified: Google's branding page could not be read; re-check before launch).

// TODO(owner): replace with the real contact and privacy email. Matches CONTACT_EMAIL in src/components/ui-text.ts.
export const PRIVACY_EMAIL = "daniellabeltramphotography@gmail.com";

// TODO(owner): confirm how many days Daniella promises for deleting an account. 30 is a proposed default.
export const DELETION_DAYS = 30;

/** Minimum password length. Must match the Supabase setting. */
export const PASSWORD_MIN_LENGTH = 12;

export const AUTH_COPY = {
  nav: {
    login: "Sign in",
    signUp: "Create account",
    navLabel: "Account",
  },

  common: {
    book: "Book a session",
    showPassword: "Show password",
    hidePassword: "Hide password",
    emailLabel: "Email",
    passwordLabel: "Password",
    tryAgain: "Try again",
    backToLogin: "Back to sign in",
    privacyLink: "How we keep your account details",
    contactDaniella: "Contact Daniella",
    noscript: "Signing in needs JavaScript. Please turn it on, or contact Daniella.",
  },

  login: {
    title: "Sign in",
    submit: "Sign in",
    working: "Signing you in…",
    forgot: "Forgot your password?",
    noAccount: "New here? Create an account",
    resendConfirm: "Send the confirmation email again",
    bookingNote: "You don't need an account to request a session.",
  },

  signUp: {
    title: "Create your account",
    intro:
      "You don't need an account to request a session. An account only lets you sign in to this site. It doesn't hold your date or reserve a time, and Daniella still confirms every date by email.",
    submit: "Create account",
    working: "Creating your account…",
    passwordHint: "Use at least {minLength} characters. A password manager is welcome.",
    // {privacyLink} is filled with privacyLink below and sits last, so no full stop follows the link.
    consent: "By creating an account, you agree to how we handle your details. {privacyLink}",
    privacyLink: "Read our privacy notice",
    haveAccount: "Already have an account? Sign in",
  },

  checkEmail: {
    title: "Check your email",
    body:
      "If this email can be used, we sent a link to {email}. Tap it to finish setting up your account. It may take a few minutes. Check your spam folder too.",
    noEmail:
      "No email after a few minutes? You may already have an account. Try signing in, or reset your password.",
    tabNote: "The link may open in a new tab or another browser. That's fine. You'll be signed in there.",
    resend: "Send the link again",
    resent: "If this email can be used, we sent a new link.",
    resendCooldown: "You can ask for another email in a minute.",
    change: "Use a different email",
  },

  confirm: {
    title: "Confirm your email",
    intro: "Tap the button to finish setting up your account.",
    button: "Confirm my email",
    working: "Checking your link…",
    done: "Your email is confirmed. You're signed in.",
    linkExpiredTitle: "This link can't be used",
    linkExpired: "This link has expired or was already used. Please sign in, or create your account again.",
  },

  reset: {
    title: "Reset your password",
    intro:
      "Enter your email. If an account exists for it, we'll send a link to choose a new password.",
    submit: "Send reset link",
    sent:
      "If an account exists for that email, we sent a link. It may take a few minutes. Check your spam folder too.",
    newTitle: "Choose a new password",
    newIntro: "Tap the button, then choose a new password.",
    startButton: "Choose a new password",
    newLabel: "New password",
    newSubmit: "Save new password",
    done: "Your password is changed. You're signed in.",
    expiredTitle: "This link can't be used",
    linkExpired: "This link has expired or was already used. Please ask for a new one.",
    requestNew: "Send a new reset link",
  },

  account: {
    // The page title (browser tab and history). Never the client's name.
    title: "Your account",
    // The h1. {name} is the profile name the client typed on Your profile.
    greeting: "Hello, {name}",
    greetingNoName: "Hello",
    namePromptTitle: "Make it yours",
    namePrompt: "Add your name so we can greet you.",
    namePromptLink: "Add your name",
    profileLink: "Edit your profile",
    signedInAs: "Signed in as {email}",
    bookingNote: "You don't need an account to request a session. Having one doesn't reserve a date.",
    reloadNote: "For your safety, you'll sign in again if you reload or close this page.",
    signOut: "Sign out",
    signedOut: "You're signed out.",
    sessionExpired: "For your safety you were signed out. Please sign in again.",
    privacyLink: "How we keep your account details",
    deleteHeading: "Delete my account",
    deleteInfo:
      "Email {privacyEmail} from the address on your account and ask us to delete it. Daniella will delete it within {deletionDays} days and tell you when it's done. Only she can do this, so please email rather than trying to delete it yourself in the app.",
    deleteButton: "Email a deletion request",
    deleteBookings:
      "Deleting your account doesn't delete session requests you already sent. If you'd like those deleted too, say so in your email.",
    // The mailto link carries no personal data: the client's own mail app adds the From address.
    deleteMailtoSubject: "Account deletion request",
  },

  profile: {
    title: "Your profile",
    intro: "Tell us what to call you, and we'll greet you by name when you sign in.",
    nameLabel: "Your name",
    nameHint: "What should we call you? Up to {maxLength} characters. Leave it empty to remove your name.",
    save: "Save",
    working: "Saving…",
    cancel: "Cancel",
    saved: "Saved.",
    loadFailed: "We couldn't load your profile right now. Please try again in a few minutes.",
    saveFailed: "We couldn't save your name right now. Please try again in a few minutes.",
    backToAccount: "Back to your account",
  },

  google: {
    // Allowed label per Google's branding summary (Unverified). Never "Google" alone. The accessible name is this text.
    button: "Continue with Google",
    working: "Opening Google…",
    // The divider between the Google button and the email form.
    or: "or",
    // /signup only, under the Google button: continuing with Google can create an account.
    // {privacyLink} is filled with signUp.privacyLink and sits last.
    signUpConsent: "If you continue with Google, you agree to how we handle your details. {privacyLink}",
    startFailed: "We couldn't open Google sign-in in this browser. Please try again, or use your email and password.",
    // /auth/callback
    callbackTitle: "Signing you in",
    callbackWorking: "Finishing your Google sign-in…",
    failedTitle: "We couldn't sign you in with Google",
    cancelled: "You cancelled signing in with Google. You can try again, or use your email and password.",
    expired:
      "Your Google sign-in took too long or was started in another tab. Please try again in this tab.",
    failed: "Something went wrong signing you in with Google. Please try again, or use your email and password.",
  },

  errors: {
    badCredentials:
      "That email and password don't match. Check them and try again, or reset your password.",
    emailNotConfirmed: "Please confirm your email first. We can send the link again.",
    emailRequired: "Please add your email so we can reach you.",
    emailInvalid: "That email doesn't look right. Please check it, for example name@example.com.",
    passwordRequired: "Please enter your password.",
    passwordShort: "Your password needs at least {minLength} characters.",
    passwordRejected: "That password can't be used. Please choose a different one.",
    rateLimited: "Too many tries. Please wait a few minutes and try again.",
    network: "We couldn't reach the server. Check your connection and try again.",
    offline: "You're offline. Sign-in needs a connection. Please reconnect and try again.",
    unavailable: "Sign-in isn't working right now. Please try again in a few minutes.",
    unavailableBooking: "You can still request a session without signing in.",
    generic: "Something went wrong on our side. Please try again.",
    // No reason is given on purpose. Shown with a link to the booking form (common.book).
    signupsClosed: "New accounts are closed for now. You can still request a session without one.",
    nameTooLong: "Please keep your name to {maxLength} characters or fewer.",
    nameBadCharacter: "Your name has a character we can't use, like a tab or a line break. Please remove it.",
    nameInvalid: "We couldn't save that name. Please check it and try again.",
    // Heading for an alert that is not about one field (field-error summaries keep "Please fix N things").
    summaryTitle: "We couldn't finish that",
  },
} as const;
