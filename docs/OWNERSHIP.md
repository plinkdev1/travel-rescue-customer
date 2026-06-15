# Ownership, License & Handover

> Plain-language summary of how ownership, licensing, and handover work for this
> software, for the **[Client]** ⇄ **[Developer]** engagement. The binding terms
> are the [`LICENSE`](../LICENSE) file plus the parties' separate services
> agreement. This is **not legal advice** — have it reviewed before you rely on it.

## Who owns what

- **Intellectual property** in the Software (source code, architecture, designs)
  is **retained by [Developer]** (the builder).
- **[Client] holds a perpetual, irrevocable license** to use, run, modify, and
  deploy the Software for its own business — including operating it commercially
  for end users. See [`LICENSE`](../LICENSE).
- **Your deployment and your data are yours.** Your Convex deployment, tenant
  content, branding/theme, third-party keys, and end-user/customer data belong
  to **[Client]**, not the builder.

## What "handover" means

- On handover you receive the **complete source** of this repository, the
  **build/run instructions** (this repo's `README` and `docs/SETUP.md` where
  present), and the **right to operate it** under the `LICENSE`.
- You own and control your own infrastructure: your **Convex deployment**, your
  **third-party keys** (kept in the `integrations` table — never hard-coded),
  your **domains**, **app-store accounts**, and **payment / Merchant-of-Record**
  accounts.
- **[Developer]'s active involvement ends at handover.** The Software is
  delivered "as is"; you are free to self-host, self-maintain, or engage anyone
  you choose to continue development.

## Support & maintenance (optional, separate)

- This license **does not** include ongoing support, maintenance, SLAs, new
  features, monitoring, or security patches.
- If you want continued help, that is a **separate, optional contract** — for
  example a monthly retainer, per-sprint work, or incident-based support.
- To arrange it, contact **[Developer contact]**.

## Third-party components & services

- The Software depends on open-source packages under their own licenses
  (MIT / Apache-2.0 / etc.) and on third-party services (Convex, Lemon Squeezy /
  Stripe / PayPal, Google Maps, Resend, Expo). Your use of those services is
  governed by **their** terms; the accounts and keys are **yours** and live in
  the `integrations` table, read server-side only.
- Sample brands in the demo (e.g. Núa Basics, Vesta, Lumen Care) are **fictional
  placeholders**; no third-party trademarks, logos, or copy are included.

## Warranty & liability

- The Software is provided **"AS IS"**, without warranties of any kind. To the
  maximum extent permitted by law, [Developer] is not liable for indirect or
  consequential damages; any liability is limited as set out in the parties'
  separate agreement.

---
_Fill the placeholders (`[Developer]`, `[Client]`, `[Developer contact]`,
effective date) at handover, and align this summary with your signed agreement._
