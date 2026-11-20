/**
 * Transactional e-mail rendering — pure functions, no database, no network.
 *
 * Every message is rendered twice: a plain-text part (what many clients show in
 * notifications, and what spam filters read) and an HTML part built from one
 * table-based layout that survives Outlook, Gmail and Apple Mail. The brand
 * (name, colour, logo) comes from the tenant's theme — nothing is hard-coded.
 *
 * Copy lives in `COPY`, keyed by locale. English is canonical; other locales are
 * added by workstream 8 and fall back to English key by key.
 */

export type EmailBrand = {
  name: string;
  /** Hex colour for the button and the top rule. */
  primaryColor: string;
  /** Absolute https URL of a wordmark image, if the tenant has one. */
  logoUrl?: string;
  /** Shown in the footer, e.g. the tenant's site. */
  siteUrl?: string;
};

export type RenderedEmail = { subject: string; text: string; html: string };

type Message = {
  subject: string;
  /** Short line shown in inbox previews. */
  preheader: string;
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  /** Small print under the button. */
  notes?: string[];
};

// ---------------------------------------------------------------------------
// Copy
// ---------------------------------------------------------------------------

type CopyKey =
  | "verify.subject" | "verify.heading" | "verify.body" | "verify.action"
  | "signIn.subject" | "signIn.heading" | "signIn.body" | "signIn.action"
  | "recovery.subject" | "recovery.heading" | "recovery.body" | "recovery.action"
  | "passwordChanged.subject" | "passwordChanged.heading" | "passwordChanged.body"
  | "emailChanged.subject" | "emailChanged.heading" | "emailChanged.body"
  | "invite.subject" | "invite.heading" | "invite.body" | "invite.bodyNoInviter" | "invite.how" | "invite.action" | "invite.expires"
  | "note.expires" | "note.sameDevice" | "note.ignore" | "note.notYou" | "footer.sentBy";

const EN: Record<CopyKey, string> = {
  "verify.subject": "Confirm your e-mail address for {brand}",
  "verify.heading": "Confirm your e-mail address",
  "verify.body": "Welcome to {brand}. Confirm that this address is yours to finish creating your account.",
  "verify.action": "Confirm e-mail address",
  "signIn.subject": "Your sign-in link for {brand}",
  "signIn.heading": "Sign in to {brand}",
  "signIn.body": "Use the button below to sign in. No password needed.",
  "signIn.action": "Sign in",
  "recovery.subject": "Reset your {brand} password",
  "recovery.heading": "Choose a new password",
  "recovery.body": "We received a request to reset the password of your {brand} account.",
  "recovery.action": "Choose a new password",
  "passwordChanged.subject": "Your {brand} password was changed",
  "passwordChanged.heading": "Your password was changed",
  "passwordChanged.body": "The password of your {brand} account was just changed.",
  "emailChanged.subject": "Your {brand} e-mail address was changed",
  "emailChanged.heading": "Your e-mail address was changed",
  "emailChanged.body": "The e-mail address of your {brand} account was changed to {email}.",
  "invite.subject": "You're invited to join {brand}",
  "invite.heading": "Join {brand} as {roles}",
  "invite.body": "{inviter} invited you to work with {brand} as {roles}.",
  "invite.bodyNoInviter": "You have been invited to work with {brand} as {roles}.",
  "invite.how": "Create your account with this e-mail address ({email}) — or sign in if you already have one — and accept the invitation.",
  "invite.action": "Accept the invitation",
  "invite.expires": "This invitation expires on {date}.",
  "note.expires": "This link works for {duration}.",
  "note.sameDevice": "Open it on the device and in the browser or app where you started.",
  "note.ignore": "If you did not ask for this, you can ignore this e-mail — nothing will change.",
  "note.notYou": "If this was not you, reset your password now and contact support.",
  "footer.sentBy": "Sent by {brand}",
};

const COPY: Record<string, Partial<Record<CopyKey, string>>> = { en: EN };

function t(locale: string | undefined, key: CopyKey, vars: Record<string, string> = {}): string {
  const base = (locale ?? "en").split("-")[0];
  const template = COPY[locale ?? "en"]?.[key] ?? COPY[base]?.[key] ?? EN[key];
  return template.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? "");
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A hex colour we are willing to put in a style attribute; anything else falls back. */
function safeColor(value: string | undefined, fallback: string): string {
  return value !== undefined && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/** Only absolute http(s) URLs (and app links) may become an href. */
function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === "javascript:" || url.protocol === "data:" || url.protocol === "vbscript:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
function readableOn(hex: string): string {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.45 ? "#111827" : "#FFFFFF";
}

function renderText(brand: EmailBrand, message: Message, locale?: string): string {
  const lines = [message.heading, "", ...message.paragraphs.flatMap((p) => [p, ""])];
  if (message.action) lines.push(`${message.action.label}:`, message.action.url, "");
  for (const note of message.notes ?? []) lines.push(note);
  lines.push("", "—", t(locale, "footer.sentBy", { brand: brand.name }) + (brand.siteUrl ? ` · ${brand.siteUrl}` : ""));
  return lines.join("\n");
}

function renderHtml(brand: EmailBrand, message: Message, locale?: string): string {
  const primary = safeColor(brand.primaryColor, "#4F46E5");
  const onPrimary = readableOn(primary);
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const logo = brand.logoUrl !== undefined ? safeUrl(brand.logoUrl) : null;
  const header =
    logo !== null && logo.startsWith("https://")
      ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand.name)}" height="32" style="display:block;height:32px;max-width:200px;border:0;">`
      : `<span style="font:700 20px/1.2 ${font};color:#111827;letter-spacing:-0.01em;">${escapeHtml(brand.name)}</span>`;
  const paragraphs = message.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font:400 16px/1.55 ${font};color:#374151;">${escapeHtml(p)}</p>`)
    .join("");
  const href = message.action ? safeUrl(message.action.url) : null;
  const button =
    message.action && href !== null
      ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr><td bgcolor="${primary}" style="border-radius:10px;">` +
        `<a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;font:600 16px/1 ${font};color:${onPrimary};text-decoration:none;border-radius:10px;">${escapeHtml(message.action.label)}</a>` +
        `</td></tr></table>` +
        `<p style="margin:0 0 20px;font:400 13px/1.5 ${font};color:#6B7280;word-break:break-all;">${escapeHtml(href)}</p>`
      : "";
  const notes = (message.notes ?? [])
    .map((n) => `<p style="margin:0 0 8px;font:400 13px/1.5 ${font};color:#6B7280;">${escapeHtml(n)}</p>`)
    .join("");
  const site = brand.siteUrl !== undefined ? safeUrl(brand.siteUrl) : null;
  const footer =
    escapeHtml(t(locale, "footer.sentBy", { brand: brand.name })) +
    (site !== null ? ` · <a href="${escapeHtml(site)}" style="color:#6B7280;">${escapeHtml(new URL(site).host)}</a>` : "");
  return (
    `<!doctype html><html lang="${escapeHtml((locale ?? "en").split("-")[0])}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">` +
    `<title>${escapeHtml(message.subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#F3F4F6;">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(message.preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F4F6;"><tr><td align="center" style="padding:32px 16px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background:#FFFFFF;border-radius:16px;border-top:4px solid ${primary};">` +
    `<tr><td style="padding:28px 32px 0;">${header}</td></tr>` +
    `<tr><td style="padding:24px 32px 8px;">` +
    `<h1 style="margin:0 0 16px;font:700 22px/1.3 ${font};color:#111827;letter-spacing:-0.01em;">${escapeHtml(message.heading)}</h1>` +
    paragraphs +
    button +
    notes +
    `</td></tr>` +
    `<tr><td style="padding:16px 32px 28px;border-top:1px solid #E5E7EB;"><p style="margin:0;font:400 12px/1.5 ${font};color:#9CA3AF;">${footer}</p></td></tr>` +
    `</table></td></tr></table></body></html>`
  );
}

function render(brand: EmailBrand, message: Message, locale?: string): RenderedEmail {
  return { subject: message.subject, text: renderText(brand, message, locale), html: renderHtml(brand, message, locale) };
}

// ---------------------------------------------------------------------------
// Sign-in e-mails
// ---------------------------------------------------------------------------

export type AuthEmailKind = "verify" | "signIn" | "recovery" | "passwordChanged" | "emailChanged" | "other";

/**
 * The sign-in library writes its e-mails in fixed English. We keep its facts —
 * the link, how long it lasts, the new address — and write the message ourselves,
 * in the brand's voice and (from workstream 8) the reader's language.
 */
export function classifyAuthEmail(subject: string | undefined): AuthEmailKind {
  switch (subject) {
    case "Validate your email address":
      return "verify";
    case "Your sign-in link":
      return "signIn";
    case "Reset your password":
      return "recovery";
    case "Your password was changed":
      return "passwordChanged";
    case "Your email address was changed":
      return "emailChanged";
    default:
      return "other";
  }
}

/** The first URL in a plain-text body (https, http, or an app link such as `myapp://…`). */
export function firstUrl(text: string): string | null {
  const match = text.match(/[a-z][a-z0-9+.-]*:\/\/[^\s<>"']+/i);
  return match ? match[0] : null;
}

/** "1 hour" from "The link stops working after 1 hour, and works only in…". */
export function linkLifetime(text: string): string | null {
  const match = text.match(/stops working after ([^,.\n]+)/);
  return match ? match[1].trim() : null;
}

export function renderAuthEmail(
  brand: EmailBrand,
  input: { subject?: string; text?: string },
  locale?: string,
): RenderedEmail {
  const kind = classifyAuthEmail(input.subject);
  const text = input.text ?? "";
  const url = firstUrl(text);
  const duration = linkLifetime(text);
  const vars = { brand: brand.name };
  const linkNotes = [
    ...(duration ? [t(locale, "note.expires", { duration })] : []),
    t(locale, "note.sameDevice"),
    t(locale, "note.ignore"),
  ];

  if ((kind === "verify" || kind === "signIn" || kind === "recovery") && url !== null) {
    return render(
      brand,
      {
        subject: t(locale, `${kind}.subject`, vars),
        preheader: t(locale, `${kind}.body`, vars),
        heading: t(locale, `${kind}.heading`, vars),
        paragraphs: [t(locale, `${kind}.body`, vars)],
        action: { label: t(locale, `${kind}.action`, vars), url },
        notes: linkNotes,
      },
      locale,
    );
  }
  if (kind === "passwordChanged") {
    return render(
      brand,
      {
        subject: t(locale, "passwordChanged.subject", vars),
        preheader: t(locale, "passwordChanged.body", vars),
        heading: t(locale, "passwordChanged.heading", vars),
        paragraphs: [t(locale, "passwordChanged.body", vars), t(locale, "note.notYou")],
      },
      locale,
    );
  }
  if (kind === "emailChanged") {
    const email = text.match(/changed to (\S+?)\.\s/)?.[1] ?? "";
    return render(
      brand,
      {
        subject: t(locale, "emailChanged.subject", vars),
        preheader: t(locale, "emailChanged.body", { ...vars, email }),
        heading: t(locale, "emailChanged.heading", vars),
        paragraphs: [t(locale, "emailChanged.body", { ...vars, email }), t(locale, "note.notYou")],
      },
      locale,
    );
  }
  // A message we do not recognise (a newer library version): keep its words,
  // add the brand's frame, and still turn its link into a button.
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p !== "" && p !== url);
  return render(
    brand,
    {
      subject: input.subject ?? brand.name,
      preheader: paragraphs[0] ?? "",
      heading: input.subject ?? brand.name,
      paragraphs,
      action: url !== null ? { label: t(locale, "signIn.action", vars), url } : undefined,
    },
    locale,
  );
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

const ROLE_LABEL: Record<string, string> = {
  platform_admin: "platform staff",
  owner: "an owner",
  admin: "an administrator",
  merchant: "a brand partner",
  spot_owner: "a spot owner",
  agent: "a spot agent",
  driver: "a driver",
  servicer: "a service partner",
  host: "a host",
  customer: "a customer",
};

/** "a driver", "an administrator and a driver", "a, b and c". */
export function describeRoles(roles: readonly string[], customRoleNames: Record<string, string> = {}): string {
  const labels = roles.map((r) => ROLE_LABEL[r] ?? customRoleNames[r] ?? r.replace(/_/g, " "));
  if (labels.length <= 1) return labels[0] ?? "a team member";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function renderInvitationEmail(
  brand: EmailBrand,
  input: { email: string; roles: string; inviterName?: string; url: string; expiresAt: number },
  locale?: string,
): RenderedEmail {
  const vars = { brand: brand.name, roles: input.roles, email: input.email, inviter: input.inviterName ?? "" };
  const date = new Date(input.expiresAt).toLocaleDateString(locale ?? "en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  const body = input.inviterName ? t(locale, "invite.body", vars) : t(locale, "invite.bodyNoInviter", vars);
  return render(
    brand,
    {
      subject: t(locale, "invite.subject", vars),
      preheader: body,
      heading: t(locale, "invite.heading", vars),
      paragraphs: [body, t(locale, "invite.how", vars)],
      action: { label: t(locale, "invite.action", vars), url: input.url },
      notes: [t(locale, "invite.expires", { date }), t(locale, "note.ignore")],
    },
    locale,
  );
}
