# Project Handoff Summary — WoodPro Cut-List & Lumber Optimizer

This folder (`C:\Users\trist\.gemini\antigravity\scratch\woodpro-cutlist`) is a standalone Antigravity project spun out of `whale-idea-scout` after identifying **Woodworking** (`87.6` High-Ticket Whale score, `3/10` maintenance decay, `$1,000–$5,000/yr` spenders) as a top low-maintenance niche.

Open this folder as your **active workspace** in your new Antigravity conversation.

---

## 1. Design Goals & Architecture
* **Zero-Maintenance / "Set & Forget" (5–10 Year Lifetime):**
  * **100% Client-Side Static Web App:** Pure HTML5 + CSS3 + ES6+ JavaScript. Zero backend, zero database, zero npm/node dependencies, zero external API calls.
  * **Free Hosting (`$0/mo`):** Ready for **Cloudflare Pages** or **GitHub Pages** directly from the project root.
  * **Zero-API Offline Pro Licensing:** Pre-generated `WOOD-XXXX-XXXX-XXXX` codes verified synchronously in-browser (works on both `https://` and `file://`).
  * **Downloadable Offline Shop Edition:** Pro users get a 1-click button to download a self-contained `.html` file (`WoodPro-CutList-Offline.html`) that runs permanently on any computer or tablet with no internet or domain required.

---

## 2. Project Files
* `index.html` — App shell, 3 calculator tabs, Pro unlock modal, and print-ready shop-sheet header.
* `styles.css` — Workshop UI styles + `@media print` stylesheet for clean PDF cut-sheets.
* `js/units.js` — Imperial fraction parser/formatter (`12 3/4"`, `3/16"`, feet/inches, `mm`) and board-foot math (`4/4`–`8/4`).
* `js/packer.js` — 2D guillotine sheet optimizer (saw kerf, grain-direction locking, edge-banding totals, **Scrap/Offcut Priority**) + 1D linear board optimizer.
* `js/license.js` — Synchronous keyed-hash verification for `WOOD-XXXX-XXXX-XXXX` codes, `?code=...` auto-unlock on checkout redirect, and `localStorage` persistence.
* `js/app.js` — UI controller, SVG cut-diagram renderer, sample presets, Free vs. Pro gating (`1` sheet / `8` parts free), and in-browser offline HTML packager.
* `tools/generate_keys.py` — Generates batches of valid Pro keys (`python tools/generate_keys.py 500 > pro_keys.txt`) for Gumroad / LemonSqueezy.
* `build_offline.py` — Bundles the app into `dist/woodpro-offline.html`.
* `README.md` — Local preview, key generation, and Cloudflare Pages deployment instructions.

---

## 3. Current Status (Verified Working)
* **Local Browser Test Passed:** Verified at `http://localhost:8123` with **0 console errors** across all 3 tabs (`Sheet Goods 2D`, `Boards & Lumber 1D`, `Board-Foot & Cost`).
* **Pro Unlock Verified:** Tested with generated key `WOOD-NNTQ-SGA5-7FKN`; confirmed multi-sheet optimization (`10/10` parts across `2` sheets) and `Offline App` download button unlock.
* **Offline Bundle Built:** `dist/woodpro-offline.html` (`77,505` bytes) built cleanly after fixing a horizontal overflow on the Board-Foot input rows in `styles.css`.

---

## 4. Suggested Next Steps in the New Conversation
1. **Review & Polish UI/UX:** Open `dist/woodpro-offline.html` (or run `python -m http.server 8080`) and tweak any copy, presets, pricing (`$24`), or visual details.
2. **Set Up Checkout (`$0` Upfront):**
   * Create a **LemonSqueezy** or **Gumroad** product (one-time purchase, no subscription).
   * Run `python tools/generate_keys.py 500 > pro_keys.txt` and upload the keys to the product's license list.
   * Set the post-purchase redirect URL to `https://<your-site>/?code={license_key}` and add receipt text reminding buyers to save their email for multi-device access.
   * Update `CHECKOUT_URL` in `js/app.js`.
3. **Deploy (`$0/mo`):** Push to GitHub and connect to **Cloudflare Pages** (build command: none, output directory: `/`). Optionally connect a custom domain (~`$10/yr` on Cloudflare Registrar).
