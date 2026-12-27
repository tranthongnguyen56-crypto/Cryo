# Cyro

> **A promise that doesn't expire.**

Cyro is a digital time capsule app that lets you lock messages, photos, and predictions until an exact future date you choose. Nothing can be opened early — not by the user, not by us. On the day you chose, it unlocks.

Built by **Bread Studios**, founded by Gleb and Manthan.

---

## What it does

| Step | Action |
|------|--------|
| ✍️ **Write** | A message, photo, or prediction — anything that matters now |
| 🔒 **Seal** | Choose the exact unlock date and recipient. Once sealed, it's immutable |
| ✨ **Reveal** | On the chosen date, the capsule unlocks and delivers itself |

---

## Brand

| Property | Value |
|----------|-------|
| **Name** | Cyro |
| **Tagline** | *A promise that doesn't expire.* |
| **Mascot** | Cy — a calm, frost-blue capsule creature who holds every sealed message |
| **Brand words** | Reliable · Trusted · Endless |

### Color palette

| Role | Light | Dark |
|------|-------|------|
| Background | `#F4F8FB` | `#0B1620` |
| Surface | `#FFFFFF` | `#121F2C` |
| Primary text | `#101D2B` | `#EAF3F8` |
| Secondary text | `#5B6F80` | `#8AA1B0` |
| Accent | `#2F6A8F` | `#7FC4E6` |
| Accent light | `#8FC3DD` | `#A9DAF0` |
| Border | `#DDE8EF` | `#1E2C3A` |

### Typography

| Role | Font |
|------|------|
| Headline | Fraunces (Google Fonts) — warm, considered serif |
| Body / UI | Inter (Google Fonts) — clean, neutral sans |

---

## Repository contents

```
/
├── index.html          # Marketing landing page
├── signin.html         # Sign in / create account
├── signout.html        # Sign out (confirm, then "you're signed out")
├── pricing.html        # Plans, shop and test checkout
├── cyro-app.html       # The app: write, seal, list and open capsules (requires sign-in)
├── cyro-game.html      # "Seal It" mini game, embedded on the landing page
├── assets/
│   ├── css/
│   │   ├── site.css    # Landing page styles
│   │   ├── app.css     # App styles
│   │   ├── auth.css    # Sign in / sign out styles
│   │   ├── checkout.css# Test checkout dialog
│   │   └── looks.css   # Theme and animation previews
│   ├── js/
│   │   ├── auth.js     # Accounts and sessions (window.CyroAuth)
│   │   ├── app.js      # App logic
│   │   ├── site.js     # Landing page behaviour
│   │   ├── timelock.js # Time-lock encryption of capsules (drand tlock)
│   │   ├── payments.js # Catalog, entitlements and the TEST-MODE checkout (window.CyroPay)
│   │   ├── looks.js    # App themes + opening animations, their previews (window.CyroLooks)
│   │   └── analytics.js# Google Analytics, shared by every page
│   ├── vendor/         # tlock-js 0.9.0, kept in the repo so old capsules always open
│   └── favicon.svg
└── README.md
```

It's a static site with no build step. Serve the folder over **https or localhost** (sign-in
uses the browser's Web Crypto API, which browsers only allow in secure contexts):

```sh
python3 -m http.server 8000   # then open http://localhost:8000
```

---

## Accounts (sign in / sign out)

- **Create account / Sign in** at `signin.html`. Opening the app while signed out redirects there
  and comes back afterwards (`signin.html?next=cyro-app.html`). With no account on the device yet,
  the page opens on "Create account".
- **Sign out** at `signout.html`, also reachable from the avatar menu in the app and the landing
  page nav. It asks first, then confirms. Signing out never opens, changes or deletes a capsule.
- "Keep me signed in" keeps the session after the browser closes. Unticked, it lasts for the tab.

**How it works today.** Cyro has no server yet, so accounts live in the browser's `localStorage`,
the same place capsules already did. Passwords are never stored. Only a random salt and a
PBKDF2-SHA256 hash (150,000 iterations) are kept. Each account's capsules are stored under their
own key (`cyro_capsules:<userId>`), so people sharing a device don't see each other's capsules.
Capsules sealed before accounts existed are adopted by the first account that opens the app.

This keeps people's capsules apart on a shared device. It is **not** real security. Anyone with
access to the browser can read local storage, and accounts don't sync across devices. When a
backend arrives, keep the `CyroAuth` API (`signUp`, `signIn`, `signOut`, `currentUser`) and swap
the storage inside `assets/js/auth.js`.

---

## Time-locked capsules

Nobody can open a capsule early: not the user, not Cyro, not anyone with the device.

1. When sealing, a random 256-bit key encrypts the message and every photo or voice note (AES-GCM).
2. That key is **time-lock encrypted** with [tlock](https://github.com/drand/tlock-js) to the
   [drand](https://drand.love) *quicknet* round for the unlock date, then thrown away.
3. Only ciphertext is stored. drand, a public randomness beacon run by the League of Entropy
   (Cloudflare, Protocol Labs, universities and others), publishes a signature every 3 seconds.
   The signature for the unlock round, which is what decrypts the key, doesn't exist until that moment.

So changing the device clock or editing the stored unlock date doesn't open anything: the app asks
drand and drand says "not yet". No database or account with drand is needed.

- **Sealing works offline.** It only needs drand's public key, which is bundled.
- **Opening needs the internet once.** After that the opened capsule is stored decrypted.
- Titles, emoji, recipient and dates stay readable so the capsule list can show them; only the
  content is locked.
- Capsules sealed before time-locking existed are locked automatically the next time the app opens.
- `assets/vendor/` holds a copy of tlock-js instead of loading it from a CDN, because capsules may
  need to open 18 years from now.

---

## Pricing and payments (test mode)

| Plan | Price | What it gives |
|---|---|---|
| Free | $0 | Up to 3 capsules waiting at once, text plus 1 photo, Frost animation |
| Cyro Plus | $2.99/month or $24.99/year | Unlimited capsules, 6 photos and 3 voice notes each, 25% off the shop |
| Single capsule | $4.99 once | Plus features for one capsule (a credit used at sealing) |
| Opening animations | Bloom $1.99, Aurora $2.99, Fireworks $2.99, all three $5.99 | The sender picks; the recipient sees it on opening day |
| App themes | Dawn $0.99, Midnight $1.99 | Changes the app's look |

**Previews and switching.** Every theme and animation can be previewed before buying: a theme shows
the app's home screen in its colors, an animation plays a looping mini opening (and, in the app, the
full-screen opening on a sample letter). Buying a theme switches the app to it; buying an animation
makes it the default for new capsules. Owned items can be switched to with "Use". Themes and
animations are defined once in `assets/js/looks.js`, so previews always match the real thing. To add
a new one, add it there and a matching product in `payments.js`.

**Promise:** sealed capsules never depend on paying. Cancelling Plus only limits what you can seal next.
The pricing page and the app's "Plan & shop" screen both say so.

**Checkout is test mode only.** `assets/js/payments.js` has two modes:

- `demo` (default): a built-in checkout that accepts only Stripe's test cards and never saves card details.

  | Card | Result |
  |---|---|
  | `4242 4242 4242 4242` | Success (any future expiry, any CVC) |
  | `5555 5555 5555 4444` | Success (Mastercard) |
  | `4000 0000 0000 0002` | Declined |
  | `4000 0000 0000 9995` | Insufficient funds |
  | `4000 0000 0000 0069` | Expired card |
  | `4000 0000 0000 0127` | Incorrect CVC |

- `stripe-links`: create Payment Links in your Stripe dashboard **in test mode**, paste them into
  `PAY_CONFIG.stripeLinks`, and set each link's after-payment redirect to
  `pricing.html?checkout=success&product=<id>` (ids: `plus_monthly`, `plus_yearly`,
  `capsule_single`, `anim_bloom`, `anim_aurora`, `anim_fireworks`, `anim_bundle`, `theme_dawn`,
  `theme_midnight`).

Purchases are recorded in the browser per account, which is fine for testing and **not safe for real
money**: anyone can edit local storage or fake the redirect. Before going live, a server has to confirm
each payment with a Stripe webhook and store entitlements (for example Supabase plus Stripe). Mobile
apps must use App Store / Google Play billing for digital items.

---

## App screens

**Home:** greeting, monthly sealing streak, start with Cy's guide or seal directly

**Create & seal flow**
1. Write (message / prediction / note, photos and voice notes)
2. Choose recipient (yourself or someone else)
3. Pick unlock date (calendar + year control + quick picks)
4. Review before sealing
5. Sealing animation
6. Sealed confirmation with countdown

**Capsules:** list, detail with "Cy's journey" progress map, hold-to-thaw reveal, shareable clip

**Also:** Cy writing guide, milestone alerts, feedback form and feedback log

---

## Key design decisions

**Urgency hierarchy on capsule cards** — capsules opening soon are visually distinct (gold chip, warm background) from long-horizon ones (18 years). A user should never have to read dates to know what's urgent.

**Reveal screen on dark background** — the unlock moment is the emotional heart of the product. It gets its own visual register: dark, glowing, cinematic.

**Recipient flow built in** — the create flow includes a dedicated screen to choose between "just me" and "someone else," with email input appearing contextually.

**Backup note on sealed confirmation** — directly addresses the trust question the 18-year parent persona will silently ask: *will this still exist?*

**Year input with +/− controls** — for long-horizon capsules (child at 18, retirement) scrolling a calendar is not viable. The year control solves this without a modal.

---

## Target personas

| Persona | Use case | Retention hook |
|---------|----------|----------------|
| **New parent** | Message for child at 18 | 18-year emotional investment |
| **Friend group** | Predictions before going separate ways | Group unlock — everyone returns |
| **Founder / maker** | Goals at start of year | New Year occasion trigger |
| **Long-distance / deployed** | Timed messages during separation | Paced delivery during a hard stretch |
| **TechTutor student** | Letter to future self at course end | Built-in curriculum moment |

---

## Brand rules (quick reference)

**DO**
- Use Fraunces only for the wordmark and section headings
- Let frost blue fill buttons and icons only — never large background areas
- Keep every button verb-first: *Seal*, *Open*, *Start* — never *Submit*
- Confirm every seal instantly — never leave the user wondering if it worked
- Make the unlock moment feel earned — a pause, then reveal

**DON'T**
- Use pure black (`#000`) for text — always the deep ink navy
- Use urgency language anywhere — no *hurry*, *limited*, or *don't miss out*
- Notify someone more than once about the same unsealed capsule
- Let the mascot's expression change — same calm face, always

---

## Company

Cyro is a product of **Bread Studios**, a digital studio focused on educational and productivity platforms, founded by Gleb and Manthan.

---

*README last updated: December 2026*
