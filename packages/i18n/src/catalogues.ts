/**
 * Travel Rescue UI string catalogues. EN is canonical; every other locale mirrors its
 * shape. Interpolation tokens: {count}, {city}, {provider}, {version}, {amount}.
 * Translations are PoC-grade starters — tenants/clients refine them like any other
 * content. Add a locale by adding one object here + an entry in `locales` (index).
 */
export type Catalogue = {
  continue: string; skip: string; getStarted: string; save: string; cancel: string; seeAll: string; gotIt: string;
  navSearch: string; navDelivery: string; navBookings: string; navProfile: string;
  homeSpotsIn: string; homeSearch: string; homeHowItWorks: string; homeTravellersChoice: string; open24h: string; openNow: string; closed: string;
  chooseKit: string; reviewConfirm: string; reserve: string; totalDueNow: string; refundableDeposit: string; kitProtection: string;
  yourBookings: string; noBookings: string; track: string; rate: string; progress: string; chat: string;
  howWasTrip: string; submitRating: string; thanks: string;
  signInRegister: string; signedIn: string; signOut: string; walletCredit: string; referEarn: string; language: string; settings: string; directions: string; navigation: string; replayOnboarding: string;
  // Referral card + checkout add-ons / tip (optional — missing locales fall back to EN).
  referBlurb?: string; referYourCode?: string; copyCode?: string; copied?: string; haveACode?: string; redeemCode?: string; enterCode?: string; redeem?: string; redeemSuccess?: string; friendsInvited?: string; creditEarned?: string;
  addOnsTitle?: string; addOnsSubtitle?: string; addOnsLine?: string; deliveryFeeLine?: string;
  tipDriverTitle?: string; tipDriverBlurb?: string; tipThanks?: string; customTip?: string;
  authTitle: string; authSubtitle: string; continueDemo: string; orLabel: string; continueEmail: string; setupInAdmin: string;
  st_confirmed: string; st_active: string; st_completed: string; st_returned: string; st_cancelled: string; st_dispatched: string;
  // Provider apps (partner / servicer / driver). Optional — missing locales fall back to EN.
  yourQueue?: string; availableLegs?: string; serviceQueue?: string; earnings?: string; totalEarned?: string; profileSettings?: string; providerType?: string; accept?: string; navigate?: string; complete?: string; noItems?: string;
  // Admin console nav.
  aOverview?: string; aReservations?: string; aIntegrations?: string; aPayments?: string; aFees?: string; aProviders?: string; aWhiteLabel?: string; aMarkets?: string; aRoles?: string; aMonetization?: string; aAudit?: string; aUsers?: string; aBrand?: string; aReviews?: string;
  // Admin: nodes, catalogue, custody, protection, deployment. Missing locales fall back to EN.
  aNodes?: string; aCatalogue?: string; aCustody?: string; aProtection?: string; aDeployment?: string;
  aCatalogueManage?: string;
} & Partial<AccountStrings> & Partial<WorkStrings> & Partial<ConsoleStrings>;

/**
 * Sign-in, account and error messages. English only for now: every other locale
 * falls back to these until the languages workstream translates them.
 * Tokens: {email}, {minutes}, {count}, {brand}.
 */
export const accountEn = {
  // Sign-in screen
  au_signIn: "Sign in",
  au_createAccount: "Create account",
  au_welcomeBack: "Welcome back",
  au_createTitle: "Create your account",
  au_signInSubtitle: "Sign in to book, track and manage your rescue kits.",
  au_createSubtitle: "It takes a minute. We'll e-mail you a link to confirm your address.",
  au_email: "E-mail address",
  au_emailPlaceholder: "you@example.com",
  au_password: "Password",
  au_newPassword: "New password",
  au_currentPassword: "Current password",
  au_passwordHint: "At least 10 characters. Avoid common passwords.",
  au_show: "Show",
  au_hide: "Hide",
  au_forgot: "Forgot your password?",
  au_emailLinkInstead: "E-mail me a sign-in link instead",
  au_usePasswordInstead: "Use a password instead",
  au_sendLink: "Send me a sign-in link",
  au_continueGoogle: "Continue with Google",
  au_continueApple: "Continue with Apple",
  au_tryDemo: "Try the demo",
  au_demoNote: "No account needed — opens a shared demo account with sample bookings.",
  au_terms: "By continuing you agree to the Terms of Service and the Privacy Policy.",
  au_browse: "Keep browsing",
  au_invited: "You've been invited. Sign in or create an account with {email} to accept.",
  // "Check your inbox"
  au_checkInbox: "Check your inbox",
  au_checkInboxVerify: "We sent a link to {email}. Open it on this device to finish creating your account.",
  au_checkInboxLink: "We sent a sign-in link to {email}. Open it on this device to sign in.",
  au_checkInboxReset: "We sent a link to {email}. Open it on this device to choose a new password.",
  au_checkInboxChange: "We sent a link to {email}. Open it on this device to confirm the new address.",
  au_sameDevice: "The link only works in the browser where you started.",
  au_resend: "Send it again",
  au_resent: "Sent again.",
  au_useDifferentEmail: "Use a different address",
  // Landing pages for e-mailed links
  au_verifying: "Confirming your address…",
  au_signingIn: "Signing you in…",
  au_confirmingChange: "Confirming your new address…",
  au_linkProblemTitle: "This link didn't work",
  au_backToSignIn: "Back to sign in",
  au_resetRequestTitle: "Reset your password",
  au_resetRequestBody: "Enter your address and we'll send you a link to choose a new password.",
  au_sendResetLink: "Send reset link",
  au_resetTitle: "Choose a new password",
  au_savePassword: "Save password and sign in",
  au_emailChanged: "Your e-mail address has been updated.",
  au_done: "Done",
  // Screens that need an account
  g_title: "Sign in to continue",
  g_bookings: "Your bookings, live tracking and receipts are kept with your account.",
  g_notifications: "Updates about your bookings arrive here once you are signed in.",
  g_profile: "Sign in to manage your details, wallet credit and privacy.",
  g_book: "Sign in or create an account to reserve — your selection is kept.",
  // Account
  ac_personal: "Personal details",
  ac_security: "Sign-in & security",
  ac_name: "Name",
  ac_phone: "Phone number",
  ac_phoneHint: "With country code, e.g. +351 912 345 678. Used by your driver or host if they need to reach you.",
  ac_marketing: "Send me offers and travel tips",
  ac_saved: "Saved.",
  ac_changePhoto: "Change photo",
  ac_removePhoto: "Remove photo",
  ac_emailAddress: "E-mail address",
  ac_changeEmail: "Change e-mail address",
  ac_newEmail: "New e-mail address",
  ac_changePassword: "Change password",
  ac_setPassword: "Set a password",
  ac_setPasswordBody: "You sign in with a link or another account. We'll e-mail you a link to choose a password.",
  ac_signOutOthers: "Sign out my other devices",
  ac_passwordChanged: "Password changed.",
  ac_devices: "Signed-in devices",
  ac_devicesCount: "{count} device(s) signed in",
  ac_thisDevice: "This device",
  ac_lastActive: "Last active {when}",
  ac_signOutEverywhere: "Sign out everywhere",
  ac_signOutEverywhereBody: "Signs you out on every device, this one included.",
  ac_privacy: "Privacy & data",
  ac_privacyBody: "Download everything we hold about you, or permanently delete your account.",
  ac_export: "Download my data",
  ac_exported: "Downloaded: {summary}",
  ac_delete: "Delete my account",
  ac_deleteWarning: "This permanently removes your name, contact details, addresses, reviews and messages. Past bookings and payments are kept, without your personal details, because the law requires records. It cannot be undone.",
  ac_deleteConfirm: "Delete forever",
  ac_deleteKeep: "Keep my account",
  ac_demoLocked: "This is the shared demo account, so this is switched off.",
  ac_invitations: "You have an invitation",
  ac_invitationBody: "{brand} invited you as {roles}.",
  ac_accept: "Accept",
  ac_decline: "Decline",
  ac_demoBadge: "Demo",
  ac_signedInAs: "Signed in as",
  ac_account: "Account",
  ac_preferences: "Preferences",
  ac_invitationBlocked_EMAIL_MISMATCH: "This invitation is for another e-mail address.",
  ac_invitationBlocked_ACCOUNT_BELONGS_TO_ANOTHER_TENANT: "This account already has bookings or credit with another brand, so it can't join this one. Use a different e-mail address.",
  ac_invitationBlocked_DEMO_ACCOUNT_RESTRICTED: "The shared demo account can't accept invitations.",
  ac_invitationAccepted: "Accepted. Open the {app} app and sign in with the same details.",
  ac_emailChangeNeedsPassword: "To change your address, set a password first.",
  ac_passwordResetSent: "We sent a link to {email}. Open it on this device to choose your password.",
  ac_fileTooLarge: "That photo is too large (5 MB at most).",
  ac_fileType: "Use a JPEG, PNG or WebP photo.",
  err_FILE_TOO_LARGE: "That file is too large.",
  err_FILE_TYPE_NOT_ALLOWED: "That kind of file isn't accepted here.",
  err_FILE_NOT_FOUND: "That upload didn't arrive. Try again.",
  err_INVITATION_EXPIRED: "That invitation is no longer valid. Ask for a new one.",
  err_EMAIL_MISMATCH: "This invitation is for another e-mail address.",
  err_ACCOUNT_BELONGS_TO_ANOTHER_TENANT: "This account already belongs to another brand.",
  err_LOCALE_NOT_SUPPORTED: "That language isn't available here.",
  // Errors
  err_INVALID_CREDENTIALS: "That e-mail and password don't match.",
  err_EMAIL_NOT_FOUND: "There's no account with that address.",
  err_USER_NOT_FOUND: "There's no account with that address yet. Create one instead?",
  err_RATE_LIMITED: "Too many attempts. Try again in {minutes} min.",
  err_EMAIL_TAKEN: "That address already has an account. Sign in instead.",
  err_INVALID_EMAIL: "Enter a valid e-mail address.",
  err_PASSWORD_TOO_SHORT: "Use at least 10 characters.",
  err_PASSWORD_TOO_LONG: "That password is too long (100 characters at most).",
  err_PASSWORD_TOO_COMMON: "That password is too easy to guess. Choose another.",
  err_PASSWORD_HAS_SURROUNDING_WHITESPACE: "A password can't start or end with a space.",
  err_INVALID_CHALLENGE: "This link has expired or was already used. Ask for a new one.",
  err_INCORRECT_CODE: "This link has expired or was already used. Ask for a new one.",
  err_INVALID_CODE: "That sign-in attempt expired. Try again.",
  err_MISSING_SECRET: "Open this link in the browser where you started — or start again here.",
  err_ACCOUNT_DISABLED: "This account has been disabled. Contact support if you think that's a mistake.",
  err_EMAIL_IN_USE: "That address belongs to an account that signs in another way. Use that way to sign in.",
  err_DEMO_DISABLED: "The demo isn't available here.",
  err_NO_DEMO_ACCOUNT: "The demo isn't available here.",
  err_DEMO_ACCOUNT_RESTRICTED: "The shared demo account can't do that.",
  err_ACCESS_DENIED: "Sign-in was cancelled.",
  err_EXPIRED: "That sign-in attempt expired. Try again.",
  err_INVALID_FLOW: "That sign-in attempt expired. Try again.",
  err_NOT_LOGGED_IN: "Sign in again to continue.",
  err_UNAUTHENTICATED: "Sign in again to continue.",
  err_WRONG_USER: "That link belongs to a different account.",
  err_RECENT_SIGN_IN_REQUIRED: "For your security, sign in again and then repeat this.",
  err_OPEN_RESERVATIONS: "You have a booking in progress. Finish or cancel it before deleting your account.",
  err_OPEN_CLAIMS: "You have an open protection claim. Wait for the decision before deleting your account.",
  err_LAST_OWNER: "You are the only owner of this business. Make someone else an owner first.",
  // Booking
  err_NO_CAPACITY: "That kit just sold out at this spot. Pick another kit or another spot — nothing was charged.",
  err_TIER_NOT_FOUND: "That kit is no longer available. Go back and choose another one — nothing was charged.",
  err_NO_ACTIVE_REGION: "We don't serve this area yet — nothing was charged.",
  err_SPOT_NOT_AVAILABLE: "That spot isn't taking bookings right now. Choose another one — nothing was charged.",
  err_SPOT_REQUIRED: "Choose a spot to collect your kit from.",
  err_FULFILMENT_MODE_UNAVAILABLE: "That way of getting your kit isn't offered here.",
  err_DISCOUNT_NOT_APPLICABLE: "That discount code can no longer be used. Remove it and try again — nothing was charged.",
  err_ADDRESS_REQUIRED: "Choose where we should deliver your kit.",
  err_ADDRESS_OUTSIDE_SERVICE_AREA: "We don't deliver to that address yet. Choose one in a city we serve.",
  err_ADDRESS_IN_USE: "That address is the destination of a booking in progress, so it can't be changed yet.",
  err_TOO_MANY_ADDRESSES: "You've saved the maximum number of addresses. Remove one first.",
  err_IN_THE_PAST: "Those dates have passed. Choose dates from today onwards.",
  err_NOT_DELIVERED_YET: "You can tip once your kit has been delivered.",
  err_NO_DRIVER_TO_TIP: "This booking has no driver to tip.",
  err_REVIEW_NOT_OPEN_YET: "You can rate this once your trip is finished.",
  err_ALREADY_REVIEWED: "You've already rated this.",
  err_NOT_A_PARTY_TO_THIS_BOOKING: "That wasn't part of this booking.",
  err_BOOKING_FAILED: "We couldn't complete your booking. Nothing was charged — check your connection and try again.",
  err_INVALID_STATE_TRANSITION: "That's no longer possible for this booking.",
  err_INVALID_INPUT: "Check what you entered and try again.",
  err_FORBIDDEN: "You don't have permission to do that.",
  err_NOT_FOUND: "That's no longer available.",
  err_NETWORK: "Can't reach the server. Check your connection and try again.",
  err_GENERIC: "Something went wrong. Try again.",
} as const;

export type AccountStrings = { [K in keyof typeof accountEn]: string };

/**
 * The provider apps (partner, driver, servicer): sign-in, the screen for an
 * account with no work yet, sealed-custody work, and the refusals the backend
 * gives a provider. English only for now, like `accountEn`.
 * Tokens: {email}, {app}, {brand}, {seal}, {name}.
 */
export const workEn = {
  // Sign-in
  wk_signInTitle: "Sign in to work",
  wk_signInSubtitle_partner: "Hand over kits, take returns in and see what you've earned.",
  wk_signInSubtitle_driver: "Take delivery and return legs and see what you've earned.",
  wk_signInSubtitle_servicer: "Inspect, launder and repair returned kits and see what you've earned.",
  wk_createSubtitle: "Use the address your operator invited. We'll e-mail you a link to confirm it.",
  wk_createNote: "Work in this app comes from an invitation. Once your account exists, the invitation appears here to accept.",
  wk_demoNote: "No account needed — opens a shared demo account with sample work.",
  wk_demoAs_agent: "Try the demo as an agent",
  wk_demoAs_host: "Try the demo as a host",
  wk_demoAs_spot_owner: "Try the demo as hub staff",
  wk_demoAs_driver: "Try the demo as a driver",
  wk_demoAs_servicer: "Try the demo as a servicer",
  wk_app_customer: "traveller",
  wk_app_partner: "Partner",
  wk_app_driver: "Driver",
  wk_app_servicer: "Servicer",
  wk_app_admin: "Admin",
  wk_app_ops: "Operations",
  wk_role_partner: "agent",
  wk_role_driver: "driver",
  wk_role_servicer: "servicer",
  // "{brand} invited you as {roles}."
  wk_roleName_owner: "an owner",
  wk_roleName_admin: "an administrator",
  wk_roleName_merchant: "a brand partner",
  wk_roleName_spot_owner: "a spot owner",
  wk_roleName_agent: "an agent",
  wk_roleName_driver: "a driver",
  wk_roleName_servicer: "a servicer",
  wk_roleName_host: "a host",
  wk_roleName_platform_admin: "platform staff",
  wk_roleName_customer: "a traveller",
  // Signed in, but nothing to do here
  wk_noAccessTitle: "No work in this app yet",
  wk_noAccessBody: "{email} is signed in, but hasn't been given work in the {app} app. Your operator can invite this address from Admin → Users & access.",
  wk_noAccessInvited: "Accept the invitation below to start.",
  wk_otherAccount: "Use a different account",
  // Account
  wk_account: "Your account",
  wk_personal: "Personal details",
  wk_personalBody: "Your name and phone number, as travellers and your operator see them.",
  wk_security: "Sign-in & security",
  wk_securityBody: "E-mail address, password, signed-in devices, your data.",
  wk_phoneHint: "With country code, e.g. +351 912 345 678. Shown to your operator; a traveller sees it only through the app.",
  // Provider profile
  wk_profile: "Your provider profile",
  wk_type_spot: "Fixed spot",
  wk_type_agent: "Flexible agent",
  wk_type_driver: "Driver",
  wk_type_servicer: "Servicer",
  wk_type_host: "Host",
  wk_typeSetByOperator: "Your provider type is set by your operator.",
  wk_status_active: "Active",
  wk_status_paused: "Paused",
  wk_status_pending: "Waiting for approval",
  wk_takingJobs: "Taking jobs",
  wk_takingJobsOff: "Paused — you won't be offered new jobs until you switch this back on.",
  wk_pendingBody: "Your operator is reviewing your profile. You'll be able to take jobs once it's approved.",
  wk_pausedByOperator: "Your operator has paused your account. Contact them to resume.",
  wk_services: "Services you offer",
  wk_servicesHint: "Switch off what you can't do right now. Your operator decides which services you may offer.",
  wk_serviceLocked: "Not approved for you",
  wk_serviceTypes: "What you service",
  wk_serviceTypesHint: "Set by your operator.",
  wk_serviceType_laundry: "Laundry",
  wk_serviceType_repair: "Repair",
  wk_serviceType_replace: "Replacement",
  wk_serviceType_recycle: "Recycling",
  wk_vehicle: "Vehicle",
  wk_vehiclePlaceholder: "e.g. scooter, e-bike, van",
  wk_saveProfile: "Save profile",
  wk_noProfile: "This account has no provider profile, so there is nothing to set here.",
  wk_mapsApp: "Navigation app",
  wk_version: "{app} · v{version}",
  // Sealed custody
  wk_sealNumber: "Seal number",
  wk_sealTypeHint: "Type the number printed on the seal, exactly as it reads.",
  wk_sealDemo: "Demo: the seal on this bag would read {seal}.",
  wk_sealDemoUse: "Use it",
  wk_stageTitle: "Where is this kit going?",
  wk_stageBody: "Choose the point that will hand it to the traveller.",
  wk_stageNone: "There is no hand-over point to send kits to yet. Ask your operator to add one.",
  wk_stageDone: "Sent to {name}.",
  wk_sealDone: "Sealed.",
  wk_dispenseDone: "Handed over.",
  wk_receiveDone: "Return received.",
  wk_receiveMismatch: "Return received — but the seal number isn't the one the traveller recorded. It has been flagged for review; keep the bag closed.",
  wk_qcOpened: "Opened for inspection.",
  wk_qcPassed: "Passed — the deposit is released.",
  wk_qcFailed: "Failed — sent to the back office as damage or loss.",
  wk_qcElsewhere: "Returned kits here are inspected by your servicing team.",
  // Jobs
  wk_offerNote: "You'll see the traveller's name and exact address once you accept.",
  wk_areaOnly: "Area only",
  wk_walkIn: "Rent to a walk-in",
  wk_walkInBody: "Set up a traveller who has no phone, right at your counter.",
  wk_chatClosed: "This booking has ended, so the chat is closed.",
  wk_chatHidden: "Message removed by a moderator.",
  wk_loading: "Loading…",
  wk_back: "Back",
  wk_errorTitle: "This didn't open",
  wk_tryAgain: "Try again",
  wk_backToStart: "Back to start",
  // Refusals a provider can meet
  err_JOB_TAKEN: "Someone else has already taken this job.",
  err_JOB_NOT_OPEN: "This job is no longer open.",
  err_JOB_NOT_FOUND: "That job is no longer available.",
  err_JOB_ALREADY_COMPLETED: "This job has already been completed.",
  err_LEG_TAKEN: "Another driver has already taken this leg.",
  err_LEG_NOT_OPEN: "This leg is no longer open.",
  err_LEG_ALREADY_COMPLETED: "This leg has already been completed and paid.",
  err_CAPABILITY_REQUIRED: "Your profile doesn't include this kind of job. Ask your operator to add it.",
  err_CAPABILITY_NOT_APPROVED: "Your operator hasn't approved that service for you.",
  err_PAUSED_BY_OPERATOR: "Your operator has paused your account. Contact them to resume.",
  err_NOT_A_PROVIDER: "This account has no provider profile.",
  err_STATUS_NOT_ALLOWED_HERE: "That step is done by the back office, not in this app.",
  err_NO_HOST_SPOT: "Your account isn't linked to a rescue point yet. Ask your operator to link your place.",
  err_NOT_YOUR_NODE: "That belongs to a different location from the one you work at.",
  err_NOT_YOUR_SPOT: "That spot isn't yours to manage.",
  err_NODE_CANNOT_DISPENSE: "This location isn't set up to hand kits over.",
  err_NODE_CANNOT_RECEIVE: "This location isn't set up to take returns in.",
  err_NOT_A_QC_HUB: "Kits are inspected at a QC hub, not here.",
  err_NOT_AN_ASSEMBLY_HUB: "Kits are assembled at an assembly hub, not here.",
  err_OPEN_AT_SEALED_NODE: "A sealed kit must never be opened at this location.",
  err_KIT_NOT_SEALED: "Seal the kit before sending it on.",
  err_INVALID_KIT_TRANSITION: "That isn't possible for this kit right now.",
  err_SEAL_INTEGRITY_FAILED: "That number doesn't match this kit's seal. Read it off the bag again — and don't hand the bag over if the seal looks broken.",
  err_SEAL_ATTEMPTS_EXCEEDED: "Too many wrong seal numbers. This handover is locked until the back office has looked at it.",
  err_CUSTODY_REVIEW_REQUIRED: "The return seal didn't match, so the back office decides this one.",
  err_RESERVATION_OR_KIT_NOT_FOUND: "This booking has no kit assigned yet.",
  err_CHAT_LOCKED: "Chat opens once the booking is confirmed.",
  err_CHAT_READONLY: "This booking has ended, so the chat is closed.",
  err_BLOCKED: "You can't message this person.",
} as const;

export type WorkStrings = { [K in keyof typeof workEn]: string };

/**
 * The admin console: sign-in, the screens for an account without access, and
 * the account page. English only for now, like `accountEn`.
 * Tokens: {email}, {page}, {brand}.
 */
export const consoleEn = {
  co_signInTitle: "Sign in to the console",
  co_signInSubtitle: "Bookings, people, money and settings — in one place.",
  co_createSubtitle: "Use the address you were invited with. We'll e-mail you a link to confirm it.",
  co_createNote: "Access to the console comes from an invitation. Once your account exists, the invitation appears here to accept.",
  co_demoAs_admin: "Try the demo as an administrator",
  co_demoAs_merchant: "Try the demo as a brand partner",
  co_demoNote: "No account needed — opens a shared demo account. Anything that would affect other visitors is switched off.",
  co_noAccessTitle: "No access to the console yet",
  co_noAccessBody: "{email} is signed in, but hasn't been given a role in the console. An owner can invite this address from Users & access.",
  co_forbiddenTitle: "This page isn't part of your role",
  co_forbiddenBody: "Your role doesn't include {page}. Ask an owner if you need it.",
  co_goTo: "Go to {page}",
  co_account: "Your account",
  co_accountSubtitle: "Your details, how you sign in, and where you are signed in.",
  co_console: "Console",
  co_group_operations: "Operations",
  co_group_catalogue: "Catalogue",
  co_group_money: "Money",
  co_group_people: "People",
  co_group_platform: "Platform",
  co_signOut: "Sign out",
} as const;

export type ConsoleStrings = { [K in keyof typeof consoleEn]: string };

const en: Catalogue = {
  continue: "Continue", skip: "Skip", getStarted: "Get started", save: "Save", cancel: "Cancel", seeAll: "See all", gotIt: "Got it",
  navSearch: "Search", navDelivery: "Delivery", navBookings: "Bookings", navProfile: "Profile",
  homeSpotsIn: "{count} spots in {city}", homeSearch: "Where do you need a kit?", homeHowItWorks: "How Travel Rescue works", homeTravellersChoice: "Traveller's choice", open24h: "Open 24h", openNow: "Open", closed: "Closed",
  chooseKit: "Choose your kit", reviewConfirm: "Review & confirm", reserve: "Reserve", totalDueNow: "Total due now", refundableDeposit: "Refundable deposit", kitProtection: "Kit Protection",
  yourBookings: "Your bookings", noBookings: "No bookings yet", track: "Track your kit", rate: "Rate your trip", progress: "Progress", chat: "Chat",
  howWasTrip: "How was your trip?", submitRating: "Submit rating", thanks: "Thank you!",
  signInRegister: "Sign in or register", signedIn: "Signed in", signOut: "Sign out", walletCredit: "Wallet credit", referEarn: "Refer & earn", language: "Language", settings: "Settings", directions: "Directions", navigation: "Navigation", replayOnboarding: "Replay onboarding",
  referBlurb: "Give friends credit on their first rescue kit, and earn credit yourself.", referYourCode: "Your code", copyCode: "Copy code", copied: "Copied", haveACode: "Have a friend's code?", redeemCode: "Redeem a code", enterCode: "Enter code", redeem: "Redeem", redeemSuccess: "Credit added to your wallet!", friendsInvited: "Friends invited", creditEarned: "Credit earned",
  addOnsTitle: "Add-ons & extras", addOnsSubtitle: "Optional packages for your rescue kit.", addOnsLine: "Add-ons", deliveryFeeLine: "Delivery fee",
  tipDriverTitle: "Tip your driver", tipDriverBlurb: "Say thanks for a great delivery — 100% goes to your driver.", tipThanks: "Thanks — your tip was sent!", customTip: "Custom amount",
  authTitle: "Sign in to see your booking", authSubtitle: "Create an account or sign in to make and manage your booking.", continueDemo: "Continue as demo traveller", orLabel: "or", continueEmail: "Continue with email", setupInAdmin: "Set up in Admin → Integrations to enable",
  st_confirmed: "Confirmed", st_active: "Active", st_completed: "Completed", st_returned: "Returned", st_cancelled: "Cancelled", st_dispatched: "Dispatched",
  yourQueue: "Your queue", availableLegs: "Available legs", serviceQueue: "Service queue", earnings: "Earnings", totalEarned: "Total earned", profileSettings: "Profile & settings", providerType: "Provider type", accept: "Accept", navigate: "Navigate", complete: "Complete", noItems: "Nothing right now",
  aOverview: "Overview", aReservations: "Reservations", aIntegrations: "Integrations", aPayments: "Payments", aFees: "Fees & payouts", aProviders: "Providers", aWhiteLabel: "White-label", aMarkets: "Markets", aRoles: "Roles & access", aMonetization: "Monetization", aAudit: "Audit log", aUsers: "Users & access", aBrand: "Brand portal", aReviews: "Reviews",
  aNodes: "Nodes & trust", aCatalogue: "Catalogue & pricing", aCustody: "Custody audit", aProtection: "Protection claims", aDeployment: "Deployment",
  aCatalogueManage: "Tiers & add-ons",
  ...accountEn,
  ...workEn,
  ...consoleEn,
};

const es: Catalogue = {
  continue: "Continuar", skip: "Omitir", getStarted: "Empezar", save: "Guardar", cancel: "Cancelar", seeAll: "Ver todo", gotIt: "Entendido",
  navSearch: "Buscar", navDelivery: "Entrega", navBookings: "Reservas", navProfile: "Perfil",
  homeSpotsIn: "{count} puntos en {city}", homeSearch: "¿Dónde necesitas un kit?", homeHowItWorks: "Cómo funciona Travel Rescue", homeTravellersChoice: "Elección del viajero", open24h: "Abierto 24h", openNow: "Abierto", closed: "Cerrado",
  chooseKit: "Elige tu kit", reviewConfirm: "Revisar y confirmar", reserve: "Reservar", totalDueNow: "Total a pagar", refundableDeposit: "Depósito reembolsable", kitProtection: "Protección del kit",
  yourBookings: "Tus reservas", noBookings: "Aún no hay reservas", track: "Sigue tu kit", rate: "Valora tu viaje", progress: "Progreso", chat: "Chat",
  howWasTrip: "¿Qué tal tu viaje?", submitRating: "Enviar valoración", thanks: "¡Gracias!",
  signInRegister: "Inicia sesión o regístrate", signedIn: "Sesión iniciada", signOut: "Cerrar sesión", walletCredit: "Saldo del monedero", referEarn: "Invita y gana", language: "Idioma", settings: "Ajustes", directions: "Indicaciones", navigation: "Navegación", replayOnboarding: "Repetir introducción",
  authTitle: "Inicia sesión para ver tu reserva", authSubtitle: "Crea una cuenta o inicia sesión para gestionar tu reserva.", continueDemo: "Continuar como viajero de prueba", orLabel: "o", continueEmail: "Continuar con correo", setupInAdmin: "Actívalo en Admin → Integraciones",
  st_confirmed: "Confirmado", st_active: "Activo", st_completed: "Completado", st_returned: "Devuelto", st_cancelled: "Cancelado", st_dispatched: "Enviado",
  yourQueue: "Tu cola", availableLegs: "Trayectos disponibles", serviceQueue: "Cola de servicio", earnings: "Ganancias", totalEarned: "Total ganado", profileSettings: "Perfil y ajustes", providerType: "Tipo de proveedor", accept: "Aceptar", navigate: "Navegar", complete: "Completar", noItems: "Nada por ahora",
  aOverview: "Resumen", aReservations: "Reservas", aIntegrations: "Integraciones", aPayments: "Pagos", aFees: "Tarifas y pagos", aProviders: "Proveedores", aWhiteLabel: "Marca blanca", aMarkets: "Mercados", aRoles: "Roles y acceso", aMonetization: "Monetización", aAudit: "Registro",
};

const ptPT: Catalogue = {
  continue: "Continuar", skip: "Ignorar", getStarted: "Começar", save: "Guardar", cancel: "Cancelar", seeAll: "Ver tudo", gotIt: "Entendi",
  navSearch: "Procurar", navDelivery: "Entrega", navBookings: "Reservas", navProfile: "Perfil",
  homeSpotsIn: "{count} pontos em {city}", homeSearch: "Onde precisas de um kit?", homeHowItWorks: "Como funciona a Travel Rescue", homeTravellersChoice: "Escolha do viajante", open24h: "Aberto 24h", openNow: "Aberto", closed: "Fechado",
  chooseKit: "Escolhe o teu kit", reviewConfirm: "Rever e confirmar", reserve: "Reservar", totalDueNow: "Total a pagar", refundableDeposit: "Depósito reembolsável", kitProtection: "Proteção do kit",
  yourBookings: "As tuas reservas", noBookings: "Ainda sem reservas", track: "Segue o teu kit", rate: "Avalia a tua viagem", progress: "Progresso", chat: "Chat",
  howWasTrip: "Como foi a tua viagem?", submitRating: "Enviar avaliação", thanks: "Obrigado!",
  signInRegister: "Inicia sessão ou regista-te", signedIn: "Sessão iniciada", signOut: "Terminar sessão", walletCredit: "Saldo da carteira", referEarn: "Convida e ganha", language: "Idioma", settings: "Definições", directions: "Direções", navigation: "Navegação", replayOnboarding: "Repetir introdução",
  authTitle: "Inicia sessão para ver a tua reserva", authSubtitle: "Cria uma conta ou inicia sessão para gerir a tua reserva.", continueDemo: "Continuar como viajante demo", orLabel: "ou", continueEmail: "Continuar com email", setupInAdmin: "Ativa em Admin → Integrações",
  st_confirmed: "Confirmado", st_active: "Ativo", st_completed: "Concluído", st_returned: "Devolvido", st_cancelled: "Cancelado", st_dispatched: "Despachado",
  yourQueue: "A tua fila", availableLegs: "Trajetos disponíveis", serviceQueue: "Fila de serviço", earnings: "Ganhos", totalEarned: "Total ganho", profileSettings: "Perfil e definições", providerType: "Tipo de fornecedor", accept: "Aceitar", navigate: "Navegar", complete: "Concluir", noItems: "Nada de momento", aOverview: "Resumo", aReservations: "Reservas", aIntegrations: "Integrações", aPayments: "Pagamentos", aFees: "Taxas e pagamentos", aProviders: "Fornecedores", aWhiteLabel: "Marca branca", aMarkets: "Mercados", aRoles: "Funções e acesso", aMonetization: "Monetização", aAudit: "Registo de auditoria",
};

const ptBR: Catalogue = {
  ...ptPT,
  skip: "Pular", getStarted: "Começar", settings: "Configurações", save: "Salvar",
  homeSearch: "Onde você precisa de um kit?", homeHowItWorks: "Como a Travel Rescue funciona", chooseKit: "Escolha seu kit", yourBookings: "Suas reservas",
  track: "Acompanhe seu kit", rate: "Avalie sua viagem", howWasTrip: "Como foi sua viagem?", signInRegister: "Entre ou cadastre-se", signOut: "Sair",
  authTitle: "Entre para ver sua reserva", continueDemo: "Continuar como viajante demo", setupInAdmin: "Ative em Admin → Integrações", replayOnboarding: "Repetir introdução",
};

const fr: Catalogue = {
  continue: "Continuer", skip: "Passer", getStarted: "Commencer", save: "Enregistrer", cancel: "Annuler", seeAll: "Voir tout", gotIt: "Compris",
  navSearch: "Recherche", navDelivery: "Livraison", navBookings: "Réservations", navProfile: "Profil",
  homeSpotsIn: "{count} points à {city}", homeSearch: "Où avez-vous besoin d'un kit ?", homeHowItWorks: "Comment fonctionne Travel Rescue", homeTravellersChoice: "Choix des voyageurs", open24h: "Ouvert 24h", openNow: "Ouvert", closed: "Fermé",
  chooseKit: "Choisissez votre kit", reviewConfirm: "Vérifier et confirmer", reserve: "Réserver", totalDueNow: "Total à payer", refundableDeposit: "Caution remboursable", kitProtection: "Protection du kit",
  yourBookings: "Vos réservations", noBookings: "Aucune réservation", track: "Suivez votre kit", rate: "Évaluez votre trajet", progress: "Progression", chat: "Discussion",
  howWasTrip: "Comment s'est passé votre trajet ?", submitRating: "Envoyer l'avis", thanks: "Merci !",
  signInRegister: "Connexion ou inscription", signedIn: "Connecté", signOut: "Déconnexion", walletCredit: "Crédit du portefeuille", referEarn: "Parrainez et gagnez", language: "Langue", settings: "Paramètres", directions: "Itinéraire", navigation: "Navigation", replayOnboarding: "Revoir l'intro",
  authTitle: "Connectez-vous pour voir votre réservation", authSubtitle: "Créez un compte ou connectez-vous pour gérer votre réservation.", continueDemo: "Continuer en tant que voyageur démo", orLabel: "ou", continueEmail: "Continuer avec l'e-mail", setupInAdmin: "Activez-le dans Admin → Intégrations",
  st_confirmed: "Confirmé", st_active: "Actif", st_completed: "Terminé", st_returned: "Rendu", st_cancelled: "Annulé", st_dispatched: "Expédié",
  yourQueue: "Votre file", availableLegs: "Trajets disponibles", serviceQueue: "File de service", earnings: "Revenus", totalEarned: "Total gagné", profileSettings: "Profil et réglages", providerType: "Type de prestataire", accept: "Accepter", navigate: "Naviguer", complete: "Terminer", noItems: "Rien pour l'instant", aOverview: "Aperçu", aReservations: "Réservations", aIntegrations: "Intégrations", aPayments: "Paiements", aFees: "Frais et versements", aProviders: "Prestataires", aWhiteLabel: "Marque blanche", aMarkets: "Marchés", aRoles: "Rôles et accès", aMonetization: "Monétisation", aAudit: "Journal d'audit",
};

const de: Catalogue = {
  continue: "Weiter", skip: "Überspringen", getStarted: "Loslegen", save: "Speichern", cancel: "Abbrechen", seeAll: "Alle ansehen", gotIt: "Verstanden",
  navSearch: "Suche", navDelivery: "Lieferung", navBookings: "Buchungen", navProfile: "Profil",
  homeSpotsIn: "{count} Stationen in {city}", homeSearch: "Wo brauchst du ein Kit?", homeHowItWorks: "So funktioniert Travel Rescue", homeTravellersChoice: "Wahl der Reisenden", open24h: "24h geöffnet", openNow: "Geöffnet", closed: "Geschlossen",
  chooseKit: "Wähle dein Kit", reviewConfirm: "Prüfen & bestätigen", reserve: "Reservieren", totalDueNow: "Jetzt fällig", refundableDeposit: "Erstattbare Kaution", kitProtection: "Kit-Schutz",
  yourBookings: "Deine Buchungen", noBookings: "Noch keine Buchungen", track: "Kit verfolgen", rate: "Reise bewerten", progress: "Fortschritt", chat: "Chat",
  howWasTrip: "Wie war deine Reise?", submitRating: "Bewertung senden", thanks: "Danke!",
  signInRegister: "Anmelden oder registrieren", signedIn: "Angemeldet", signOut: "Abmelden", walletCredit: "Guthaben", referEarn: "Empfehlen & verdienen", language: "Sprache", settings: "Einstellungen", directions: "Route", navigation: "Navigation", replayOnboarding: "Einführung wiederholen",
  authTitle: "Melde dich an, um deine Buchung zu sehen", authSubtitle: "Erstelle ein Konto oder melde dich an, um deine Buchung zu verwalten.", continueDemo: "Als Demo-Reisender fortfahren", orLabel: "oder", continueEmail: "Mit E-Mail fortfahren", setupInAdmin: "In Admin → Integrationen aktivieren",
  st_confirmed: "Bestätigt", st_active: "Aktiv", st_completed: "Abgeschlossen", st_returned: "Zurückgegeben", st_cancelled: "Storniert", st_dispatched: "Versandt",
  yourQueue: "Deine Warteschlange", availableLegs: "Verfügbare Strecken", serviceQueue: "Service-Warteschlange", earnings: "Einnahmen", totalEarned: "Gesamt verdient", profileSettings: "Profil & Einstellungen", providerType: "Anbietertyp", accept: "Annehmen", navigate: "Navigieren", complete: "Abschließen", noItems: "Gerade nichts", aOverview: "Übersicht", aReservations: "Reservierungen", aIntegrations: "Integrationen", aPayments: "Zahlungen", aFees: "Gebühren & Auszahlungen", aProviders: "Anbieter", aWhiteLabel: "White-Label", aMarkets: "Märkte", aRoles: "Rollen & Zugriff", aMonetization: "Monetarisierung", aAudit: "Audit-Protokoll",
};

const it: Catalogue = {
  continue: "Continua", skip: "Salta", getStarted: "Inizia", save: "Salva", cancel: "Annulla", seeAll: "Vedi tutto", gotIt: "Capito",
  navSearch: "Cerca", navDelivery: "Consegna", navBookings: "Prenotazioni", navProfile: "Profilo",
  homeSpotsIn: "{count} punti a {city}", homeSearch: "Dove ti serve un kit?", homeHowItWorks: "Come funziona Travel Rescue", homeTravellersChoice: "Scelta dei viaggiatori", open24h: "Aperto 24h", openNow: "Aperto", closed: "Chiuso",
  chooseKit: "Scegli il tuo kit", reviewConfirm: "Rivedi e conferma", reserve: "Prenota", totalDueNow: "Totale da pagare", refundableDeposit: "Cauzione rimborsabile", kitProtection: "Protezione kit",
  yourBookings: "Le tue prenotazioni", noBookings: "Ancora nessuna prenotazione", track: "Segui il tuo kit", rate: "Valuta il viaggio", progress: "Avanzamento", chat: "Chat",
  howWasTrip: "Com'è andato il viaggio?", submitRating: "Invia valutazione", thanks: "Grazie!",
  signInRegister: "Accedi o registrati", signedIn: "Accesso eseguito", signOut: "Esci", walletCredit: "Credito portafoglio", referEarn: "Invita e guadagna", language: "Lingua", settings: "Impostazioni", directions: "Indicazioni", navigation: "Navigazione", replayOnboarding: "Rivedi introduzione",
  authTitle: "Accedi per vedere la prenotazione", authSubtitle: "Crea un account o accedi per gestire la prenotazione.", continueDemo: "Continua come viaggiatore demo", orLabel: "o", continueEmail: "Continua con email", setupInAdmin: "Attiva in Admin → Integrazioni",
  st_confirmed: "Confermato", st_active: "Attivo", st_completed: "Completato", st_returned: "Restituito", st_cancelled: "Annullato", st_dispatched: "Spedito",
  yourQueue: "La tua coda", availableLegs: "Tratte disponibili", serviceQueue: "Coda di servizio", earnings: "Guadagni", totalEarned: "Totale guadagnato", profileSettings: "Profilo e impostazioni", providerType: "Tipo di fornitore", accept: "Accetta", navigate: "Naviga", complete: "Completa", noItems: "Niente al momento", aOverview: "Panoramica", aReservations: "Prenotazioni", aIntegrations: "Integrazioni", aPayments: "Pagamenti", aFees: "Commissioni e pagamenti", aProviders: "Fornitori", aWhiteLabel: "White-label", aMarkets: "Mercati", aRoles: "Ruoli e accessi", aMonetization: "Monetizzazione", aAudit: "Registro attività",
};

const nl: Catalogue = {
  continue: "Doorgaan", skip: "Overslaan", getStarted: "Beginnen", save: "Opslaan", cancel: "Annuleren", seeAll: "Alles bekijken", gotIt: "Begrepen",
  navSearch: "Zoeken", navDelivery: "Bezorging", navBookings: "Boekingen", navProfile: "Profiel",
  homeSpotsIn: "{count} punten in {city}", homeSearch: "Waar heb je een kit nodig?", homeHowItWorks: "Hoe Travel Rescue werkt", homeTravellersChoice: "Keuze van reizigers", open24h: "24u open", openNow: "Open", closed: "Gesloten",
  chooseKit: "Kies je kit", reviewConfirm: "Controleer & bevestig", reserve: "Reserveren", totalDueNow: "Nu te betalen", refundableDeposit: "Terugbetaalbare borg", kitProtection: "Kit-bescherming",
  yourBookings: "Je boekingen", noBookings: "Nog geen boekingen", track: "Volg je kit", rate: "Beoordeel je reis", progress: "Voortgang", chat: "Chat",
  howWasTrip: "Hoe was je reis?", submitRating: "Beoordeling versturen", thanks: "Bedankt!",
  signInRegister: "Inloggen of registreren", signedIn: "Ingelogd", signOut: "Uitloggen", walletCredit: "Wallet-tegoed", referEarn: "Verwijs & verdien", language: "Taal", settings: "Instellingen", directions: "Routebeschrijving", navigation: "Navigatie", replayOnboarding: "Introductie opnieuw",
  authTitle: "Log in om je boeking te zien", authSubtitle: "Maak een account of log in om je boeking te beheren.", continueDemo: "Doorgaan als demoreiziger", orLabel: "of", continueEmail: "Doorgaan met e-mail", setupInAdmin: "Inschakelen in Admin → Integraties",
  st_confirmed: "Bevestigd", st_active: "Actief", st_completed: "Voltooid", st_returned: "Geretourneerd", st_cancelled: "Geannuleerd", st_dispatched: "Verzonden",
  yourQueue: "Je wachtrij", availableLegs: "Beschikbare ritten", serviceQueue: "Servicewachtrij", earnings: "Inkomsten", totalEarned: "Totaal verdiend", profileSettings: "Profiel & instellingen", providerType: "Type aanbieder", accept: "Accepteren", navigate: "Navigeren", complete: "Voltooien", noItems: "Nu even niets", aOverview: "Overzicht", aReservations: "Reserveringen", aIntegrations: "Integraties", aPayments: "Betalingen", aFees: "Kosten & uitbetalingen", aProviders: "Aanbieders", aWhiteLabel: "White-label", aMarkets: "Markten", aRoles: "Rollen & toegang", aMonetization: "Monetisatie", aAudit: "Auditlogboek",
};

const sv: Catalogue = {
  continue: "Fortsätt", skip: "Hoppa över", getStarted: "Kom igång", save: "Spara", cancel: "Avbryt", seeAll: "Visa allt", gotIt: "Uppfattat",
  navSearch: "Sök", navDelivery: "Leverans", navBookings: "Bokningar", navProfile: "Profil",
  homeSpotsIn: "{count} platser i {city}", homeSearch: "Var behöver du ett kit?", homeHowItWorks: "Så funkar Travel Rescue", homeTravellersChoice: "Resenärernas val", open24h: "Öppet dygnet runt", openNow: "Öppet", closed: "Stängt",
  chooseKit: "Välj ditt kit", reviewConfirm: "Granska & bekräfta", reserve: "Boka", totalDueNow: "Att betala nu", refundableDeposit: "Återbetalbar deposition", kitProtection: "Kit-skydd",
  yourBookings: "Dina bokningar", noBookings: "Inga bokningar än", track: "Spåra ditt kit", rate: "Betygsätt resan", progress: "Förlopp", chat: "Chatt",
  howWasTrip: "Hur var resan?", submitRating: "Skicka betyg", thanks: "Tack!",
  signInRegister: "Logga in eller registrera", signedIn: "Inloggad", signOut: "Logga ut", walletCredit: "Plånbokssaldo", referEarn: "Tipsa & tjäna", language: "Språk", settings: "Inställningar", directions: "Vägbeskrivning", navigation: "Navigering", replayOnboarding: "Spela upp introduktion",
  authTitle: "Logga in för att se din bokning", authSubtitle: "Skapa ett konto eller logga in för att hantera din bokning.", continueDemo: "Fortsätt som demoresenär", orLabel: "eller", continueEmail: "Fortsätt med e-post", setupInAdmin: "Aktivera i Admin → Integrationer",
  st_confirmed: "Bekräftad", st_active: "Aktiv", st_completed: "Slutförd", st_returned: "Återlämnad", st_cancelled: "Avbruten", st_dispatched: "Skickad",
  yourQueue: "Din kö", availableLegs: "Tillgängliga sträckor", serviceQueue: "Servicekö", earnings: "Intäkter", totalEarned: "Totalt intjänat", profileSettings: "Profil & inställningar", providerType: "Leverantörstyp", accept: "Acceptera", navigate: "Navigera", complete: "Slutför", noItems: "Inget just nu", aOverview: "Översikt", aReservations: "Bokningar", aIntegrations: "Integrationer", aPayments: "Betalningar", aFees: "Avgifter & utbetalningar", aProviders: "Leverantörer", aWhiteLabel: "White-label", aMarkets: "Marknader", aRoles: "Roller & åtkomst", aMonetization: "Intäktsgenerering", aAudit: "Granskningslogg",
};

const pl: Catalogue = {
  continue: "Dalej", skip: "Pomiń", getStarted: "Zaczynaj", save: "Zapisz", cancel: "Anuluj", seeAll: "Zobacz wszystko", gotIt: "Rozumiem",
  navSearch: "Szukaj", navDelivery: "Dostawa", navBookings: "Rezerwacje", navProfile: "Profil",
  homeSpotsIn: "{count} punktów w {city}", homeSearch: "Gdzie potrzebujesz zestawu?", homeHowItWorks: "Jak działa Travel Rescue", homeTravellersChoice: "Wybór podróżnych", open24h: "Otwarte 24h", openNow: "Otwarte", closed: "Zamknięte",
  chooseKit: "Wybierz zestaw", reviewConfirm: "Sprawdź i potwierdź", reserve: "Rezerwuj", totalDueNow: "Do zapłaty", refundableDeposit: "Zwrotna kaucja", kitProtection: "Ochrona zestawu",
  yourBookings: "Twoje rezerwacje", noBookings: "Brak rezerwacji", track: "Śledź zestaw", rate: "Oceń podróż", progress: "Postęp", chat: "Czat",
  howWasTrip: "Jak minęła podróż?", submitRating: "Wyślij ocenę", thanks: "Dziękujemy!",
  signInRegister: "Zaloguj się lub zarejestruj", signedIn: "Zalogowano", signOut: "Wyloguj", walletCredit: "Środki w portfelu", referEarn: "Poleć i zarabiaj", language: "Język", settings: "Ustawienia", directions: "Trasa", navigation: "Nawigacja", replayOnboarding: "Powtórz wprowadzenie",
  authTitle: "Zaloguj się, aby zobaczyć rezerwację", authSubtitle: "Utwórz konto lub zaloguj się, aby zarządzać rezerwacją.", continueDemo: "Kontynuuj jako podróżny demo", orLabel: "lub", continueEmail: "Kontynuuj z e-mailem", setupInAdmin: "Włącz w Admin → Integracje",
  st_confirmed: "Potwierdzone", st_active: "Aktywne", st_completed: "Zakończone", st_returned: "Zwrócone", st_cancelled: "Anulowane", st_dispatched: "Wysłane",
  yourQueue: "Twoja kolejka", availableLegs: "Dostępne trasy", serviceQueue: "Kolejka serwisowa", earnings: "Zarobki", totalEarned: "Łącznie zarobiono", profileSettings: "Profil i ustawienia", providerType: "Typ dostawcy", accept: "Akceptuj", navigate: "Nawiguj", complete: "Zakończ", noItems: "Nic w tej chwili", aOverview: "Przegląd", aReservations: "Rezerwacje", aIntegrations: "Integracje", aPayments: "Płatności", aFees: "Opłaty i wypłaty", aProviders: "Dostawcy", aWhiteLabel: "White-label", aMarkets: "Rynki", aRoles: "Role i dostęp", aMonetization: "Monetyzacja", aAudit: "Dziennik audytu",
};

const tr: Catalogue = {
  continue: "Devam", skip: "Atla", getStarted: "Başla", save: "Kaydet", cancel: "İptal", seeAll: "Tümünü gör", gotIt: "Anladım",
  navSearch: "Ara", navDelivery: "Teslimat", navBookings: "Rezervasyonlar", navProfile: "Profil",
  homeSpotsIn: "{city} içinde {count} nokta", homeSearch: "Kiti nerede istiyorsun?", homeHowItWorks: "Travel Rescue nasıl çalışır", homeTravellersChoice: "Gezgin tercihi", open24h: "24s açık", openNow: "Açık", closed: "Kapalı",
  chooseKit: "Kitini seç", reviewConfirm: "Gözden geçir ve onayla", reserve: "Rezerve et", totalDueNow: "Şimdi ödenecek", refundableDeposit: "İade edilebilir depozito", kitProtection: "Kit koruması",
  yourBookings: "Rezervasyonların", noBookings: "Henüz rezervasyon yok", track: "Kitini takip et", rate: "Yolculuğunu değerlendir", progress: "İlerleme", chat: "Sohbet",
  howWasTrip: "Yolculuğun nasıldı?", submitRating: "Değerlendir", thanks: "Teşekkürler!",
  signInRegister: "Giriş yap veya kaydol", signedIn: "Giriş yapıldı", signOut: "Çıkış yap", walletCredit: "Cüzdan bakiyesi", referEarn: "Davet et ve kazan", language: "Dil", settings: "Ayarlar", directions: "Yol tarifi", navigation: "Navigasyon", replayOnboarding: "Tanıtımı tekrar oynat",
  authTitle: "Rezervasyonunu görmek için giriş yap", authSubtitle: "Rezervasyonunu yönetmek için hesap oluştur veya giriş yap.", continueDemo: "Demo gezgin olarak devam et", orLabel: "veya", continueEmail: "E-posta ile devam et", setupInAdmin: "Admin → Entegrasyonlar'da etkinleştir",
  st_confirmed: "Onaylandı", st_active: "Etkin", st_completed: "Tamamlandı", st_returned: "İade edildi", st_cancelled: "İptal edildi", st_dispatched: "Gönderildi",
  yourQueue: "Sıranız", availableLegs: "Uygun rotalar", serviceQueue: "Servis sırası", earnings: "Kazançlar", totalEarned: "Toplam kazanç", profileSettings: "Profil ve ayarlar", providerType: "Sağlayıcı türü", accept: "Kabul et", navigate: "Yol tarifi", complete: "Tamamla", noItems: "Şu anda bir şey yok", aOverview: "Genel bakış", aReservations: "Rezervasyonlar", aIntegrations: "Entegrasyonlar", aPayments: "Ödemeler", aFees: "Ücretler ve ödemeler", aProviders: "Sağlayıcılar", aWhiteLabel: "Beyaz etiket", aMarkets: "Pazarlar", aRoles: "Roller ve erişim", aMonetization: "Para kazanma", aAudit: "Denetim günlüğü",
};

const ru: Catalogue = {
  continue: "Продолжить", skip: "Пропустить", getStarted: "Начать", save: "Сохранить", cancel: "Отмена", seeAll: "Показать все", gotIt: "Понятно",
  navSearch: "Поиск", navDelivery: "Доставка", navBookings: "Брони", navProfile: "Профиль",
  homeSpotsIn: "{count} точек в {city}", homeSearch: "Где нужен набор?", homeHowItWorks: "Как работает Travel Rescue", homeTravellersChoice: "Выбор путешественников", open24h: "Круглосуточно", openNow: "Открыто", closed: "Закрыто",
  chooseKit: "Выберите набор", reviewConfirm: "Проверить и подтвердить", reserve: "Забронировать", totalDueNow: "К оплате", refundableDeposit: "Возвратный депозит", kitProtection: "Защита набора",
  yourBookings: "Ваши брони", noBookings: "Пока нет броней", track: "Отследить набор", rate: "Оцените поездку", progress: "Прогресс", chat: "Чат",
  howWasTrip: "Как прошла поездка?", submitRating: "Отправить оценку", thanks: "Спасибо!",
  signInRegister: "Войти или зарегистрироваться", signedIn: "Вы вошли", signOut: "Выйти", walletCredit: "Баланс кошелька", referEarn: "Приглашай и зарабатывай", language: "Язык", settings: "Настройки", directions: "Маршрут", navigation: "Навигация", replayOnboarding: "Повторить введение",
  authTitle: "Войдите, чтобы увидеть бронь", authSubtitle: "Создайте аккаунт или войдите, чтобы управлять бронью.", continueDemo: "Продолжить как демо-путешественник", orLabel: "или", continueEmail: "Продолжить по эл. почте", setupInAdmin: "Включите в Admin → Интеграции",
  st_confirmed: "Подтверждено", st_active: "Активно", st_completed: "Завершено", st_returned: "Возвращено", st_cancelled: "Отменено", st_dispatched: "Отправлено",
  yourQueue: "Ваша очередь", availableLegs: "Доступные маршруты", serviceQueue: "Очередь обслуживания", earnings: "Доход", totalEarned: "Всего заработано", profileSettings: "Профиль и настройки", providerType: "Тип поставщика", accept: "Принять", navigate: "Навигация", complete: "Завершить", noItems: "Сейчас ничего нет", aOverview: "Обзор", aReservations: "Брони", aIntegrations: "Интеграции", aPayments: "Платежи", aFees: "Сборы и выплаты", aProviders: "Поставщики", aWhiteLabel: "White-label", aMarkets: "Рынки", aRoles: "Роли и доступ", aMonetization: "Монетизация", aAudit: "Журнал аудита",
};

const ar: Catalogue = {
  continue: "متابعة", skip: "تخطٍّ", getStarted: "ابدأ", save: "حفظ", cancel: "إلغاء", seeAll: "عرض الكل", gotIt: "فهمت",
  navSearch: "بحث", navDelivery: "توصيل", navBookings: "الحجوزات", navProfile: "الملف",
  homeSpotsIn: "{count} نقطة في {city}", homeSearch: "أين تحتاج إلى حقيبة؟", homeHowItWorks: "كيف يعمل Travel Rescue", homeTravellersChoice: "اختيار المسافرين", open24h: "مفتوح ٢٤ ساعة", openNow: "مفتوح", closed: "مغلق",
  chooseKit: "اختر حقيبتك", reviewConfirm: "مراجعة وتأكيد", reserve: "احجز", totalDueNow: "المبلغ المستحق", refundableDeposit: "وديعة قابلة للاسترداد", kitProtection: "حماية الحقيبة",
  yourBookings: "حجوزاتك", noBookings: "لا حجوزات بعد", track: "تتبّع حقيبتك", rate: "قيّم رحلتك", progress: "التقدّم", chat: "محادثة",
  howWasTrip: "كيف كانت رحلتك؟", submitRating: "إرسال التقييم", thanks: "شكرًا!",
  signInRegister: "تسجيل الدخول أو الاشتراك", signedIn: "تم تسجيل الدخول", signOut: "تسجيل الخروج", walletCredit: "رصيد المحفظة", referEarn: "ادعُ واربح", language: "اللغة", settings: "الإعدادات", directions: "الاتجاهات", navigation: "الملاحة", replayOnboarding: "إعادة التعريف",
  authTitle: "سجّل الدخول لرؤية حجزك", authSubtitle: "أنشئ حسابًا أو سجّل الدخول لإدارة حجزك.", continueDemo: "المتابعة كمسافر تجريبي", orLabel: "أو", continueEmail: "المتابعة بالبريد", setupInAdmin: "فعّله في الإدارة ← التكاملات",
  st_confirmed: "مؤكد", st_active: "نشط", st_completed: "مكتمل", st_returned: "أُعيد", st_cancelled: "أُلغي", st_dispatched: "أُرسل",
  yourQueue: "قائمتك", availableLegs: "الرحلات المتاحة", serviceQueue: "قائمة الصيانة", earnings: "الأرباح", totalEarned: "إجمالي الأرباح", profileSettings: "الملف والإعدادات", providerType: "نوع المزوّد", accept: "قبول", navigate: "تنقّل", complete: "إكمال", noItems: "لا شيء الآن",
  aOverview: "نظرة عامة", aReservations: "الحجوزات", aIntegrations: "التكاملات", aPayments: "المدفوعات", aFees: "الرسوم والمدفوعات", aProviders: "المزوّدون", aWhiteLabel: "العلامة البيضاء", aMarkets: "الأسواق", aRoles: "الأدوار والوصول", aMonetization: "تحقيق الدخل", aAudit: "سجل التدقيق",
};

const ja: Catalogue = {
  continue: "続ける", skip: "スキップ", getStarted: "はじめる", save: "保存", cancel: "キャンセル", seeAll: "すべて見る", gotIt: "了解",
  navSearch: "検索", navDelivery: "配達", navBookings: "予約", navProfile: "プロフィール",
  homeSpotsIn: "{city}の{count}か所", homeSearch: "どこでキットが必要ですか？", homeHowItWorks: "Travel Rescueの仕組み", homeTravellersChoice: "旅行者の選択", open24h: "24時間営業", openNow: "営業中", closed: "閉店",
  chooseKit: "キットを選ぶ", reviewConfirm: "確認して予約", reserve: "予約する", totalDueNow: "お支払い合計", refundableDeposit: "返金可能なデポジット", kitProtection: "キット補償",
  yourBookings: "あなたの予約", noBookings: "予約はまだありません", track: "キットを追跡", rate: "旅行を評価", progress: "進行状況", chat: "チャット",
  howWasTrip: "旅行はいかがでしたか？", submitRating: "評価を送信", thanks: "ありがとう！",
  signInRegister: "ログインまたは登録", signedIn: "ログイン済み", signOut: "ログアウト", walletCredit: "ウォレット残高", referEarn: "紹介して獲得", language: "言語", settings: "設定", directions: "経路", navigation: "ナビ", replayOnboarding: "案内を再生",
  authTitle: "予約を見るにはログイン", authSubtitle: "アカウントを作成またはログインして予約を管理します。", continueDemo: "デモ旅行者として続行", orLabel: "または", continueEmail: "メールで続行", setupInAdmin: "管理 → 連携で有効化",
  st_confirmed: "確認済み", st_active: "進行中", st_completed: "完了", st_returned: "返却済み", st_cancelled: "キャンセル", st_dispatched: "発送済み",
  yourQueue: "あなたのキュー", availableLegs: "対応可能な区間", serviceQueue: "サービスキュー", earnings: "収益", totalEarned: "合計収益", profileSettings: "プロフィールと設定", providerType: "提供者タイプ", accept: "受ける", navigate: "ナビ", complete: "完了", noItems: "今はありません",
  aOverview: "概要", aReservations: "予約", aIntegrations: "連携", aPayments: "支払い", aFees: "料金と支払い", aProviders: "提供者", aWhiteLabel: "ホワイトラベル", aMarkets: "地域", aRoles: "権限", aMonetization: "収益化", aAudit: "監査ログ",
};

const ko: Catalogue = {
  continue: "계속", skip: "건너뛰기", getStarted: "시작하기", save: "저장", cancel: "취소", seeAll: "모두 보기", gotIt: "확인",
  navSearch: "검색", navDelivery: "배송", navBookings: "예약", navProfile: "프로필",
  homeSpotsIn: "{city}의 {count}곳", homeSearch: "어디에서 키트가 필요하세요?", homeHowItWorks: "Travel Rescue 이용 방법", homeTravellersChoice: "여행자의 선택", open24h: "24시간 영업", openNow: "영업 중", closed: "영업 종료",
  chooseKit: "키트 선택", reviewConfirm: "확인 및 예약", reserve: "예약하기", totalDueNow: "결제 금액", refundableDeposit: "환불 가능 보증금", kitProtection: "키트 보호",
  yourBookings: "내 예약", noBookings: "아직 예약이 없습니다", track: "키트 추적", rate: "여행 평가", progress: "진행 상황", chat: "채팅",
  howWasTrip: "여행은 어떠셨나요?", submitRating: "평가 제출", thanks: "감사합니다!",
  signInRegister: "로그인 또는 가입", signedIn: "로그인됨", signOut: "로그아웃", walletCredit: "지갑 잔액", referEarn: "추천하고 적립", language: "언어", settings: "설정", directions: "길찾기", navigation: "내비게이션", replayOnboarding: "소개 다시 보기",
  authTitle: "예약을 보려면 로그인", authSubtitle: "계정을 만들거나 로그인하여 예약을 관리하세요.", continueDemo: "데모 여행자로 계속", orLabel: "또는", continueEmail: "이메일로 계속", setupInAdmin: "관리 → 연동에서 활성화",
  st_confirmed: "확정됨", st_active: "진행 중", st_completed: "완료됨", st_returned: "반납됨", st_cancelled: "취소됨", st_dispatched: "발송됨",
  yourQueue: "내 대기열", availableLegs: "가능한 구간", serviceQueue: "서비스 대기열", earnings: "수익", totalEarned: "총 수익", profileSettings: "프로필 및 설정", providerType: "제공자 유형", accept: "수락", navigate: "내비게이션", complete: "완료", noItems: "지금은 없음", aOverview: "개요", aReservations: "예약", aIntegrations: "통합", aPayments: "결제", aFees: "수수료 및 정산", aProviders: "제공자", aWhiteLabel: "화이트라벨", aMarkets: "마켓", aRoles: "역할 및 접근", aMonetization: "수익화", aAudit: "감사 로그",
};

const zh: Catalogue = {
  continue: "继续", skip: "跳过", getStarted: "开始", save: "保存", cancel: "取消", seeAll: "查看全部", gotIt: "知道了",
  navSearch: "搜索", navDelivery: "配送", navBookings: "预订", navProfile: "我的",
  homeSpotsIn: "{city}的{count}个地点", homeSearch: "你在哪里需要套装？", homeHowItWorks: "Travel Rescue 如何运作", homeTravellersChoice: "旅行者之选", open24h: "24小时营业", openNow: "营业中", closed: "已关闭",
  chooseKit: "选择你的套装", reviewConfirm: "确认并预订", reserve: "预订", totalDueNow: "现需支付", refundableDeposit: "可退押金", kitProtection: "套装保障",
  yourBookings: "你的预订", noBookings: "暂无预订", track: "追踪套装", rate: "评价行程", progress: "进度", chat: "聊天",
  howWasTrip: "你的行程如何？", submitRating: "提交评价", thanks: "谢谢！",
  signInRegister: "登录或注册", signedIn: "已登录", signOut: "退出登录", walletCredit: "钱包余额", referEarn: "推荐有奖", language: "语言", settings: "设置", directions: "导航", navigation: "导航", replayOnboarding: "重看引导",
  authTitle: "登录以查看预订", authSubtitle: "创建账户或登录以管理你的预订。", continueDemo: "以演示旅客身份继续", orLabel: "或", continueEmail: "使用邮箱继续", setupInAdmin: "在管理后台 → 集成中启用",
  st_confirmed: "已确认", st_active: "进行中", st_completed: "已完成", st_returned: "已归还", st_cancelled: "已取消", st_dispatched: "已发出",
  yourQueue: "你的队列", availableLegs: "可接单的行程", serviceQueue: "服务队列", earnings: "收入", totalEarned: "累计收入", profileSettings: "个人资料与设置", providerType: "服务方类型", accept: "接受", navigate: "导航", complete: "完成", noItems: "暂时没有", aOverview: "概览", aReservations: "预订", aIntegrations: "集成", aPayments: "支付", aFees: "费用与结算", aProviders: "服务方", aWhiteLabel: "白标", aMarkets: "市场", aRoles: "角色与权限", aMonetization: "变现", aAudit: "审计日志",
};

export const catalogues = {
  en, es, "pt-PT": ptPT, "pt-BR": ptBR, fr, de, it, nl, sv, pl, tr, ru, ar, ja, ko, zh,
} as const;
