# WoodPro Cut-List & Lumber Optimizer

A zero-maintenance, 100% client-side woodworking cut-list optimizer, linear lumber planner, and board-foot estimator.

## Features
- **2D Sheet Goods Optimizer:** Guillotine cuts (table saw / track saw compatible), saw kerf deduction, grain-direction locking, edge-banding length total, and **Scrap/Offcut Priority** (uses leftover pieces first).
- **Imperial Fractions & Metric:** Understands `12 3/4"`, `3/16"`, decimals, feet/inches, and `mm`.
- **1D Linear Boards:** Optimizes cuts across `2×4`s, trim, and hardwood strips.
- **Board-Foot & Project Quote:** `4/4` to `8/4` thickness presets, waste %, and hardware/finish allowance.
- **Zero-API Offline Pro Unlock:** Pre-generated `WOOD-XXXX-XXXX-XXXX` keys verified locally in the browser (no external server or API calls), plus a **1-click Download Offline Shop App (.html)** button for Pro users.

## Quick Local Preview
```powershell
python -m http.server 8080
```
Then open `http://localhost:8080`.

## Generating Pro License Keys (For Gumroad / LemonSqueezy)
```powershell
python tools/generate_keys.py 500 > pro_keys.txt
```
1. Upload `pro_keys.txt` to your Gumroad or LemonSqueezy product's license key list.
2. Set the post-purchase redirect URL to `https://yourdomain.com/?code={license_key}` so buyers auto-unlock immediately.
3. Update `CHECKOUT_URL` in `js/app.js` with your product's checkout link.

## Building the Standalone Offline File
```powershell
python build_offline.py
```
Outputs `dist/woodpro-offline.html`.

## Zero-Cost Deployment (Cloudflare Pages)
1. Push this folder to a GitHub repo (or upload directly in Cloudflare Pages).
2. Set build command to *(none)* and output directory to `/` (root).
3. Hosting cost: **$0/month**, unlimited bandwidth.
