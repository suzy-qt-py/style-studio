# ✦ Style Studio — prototype

Your closet, your colours, your outfits — all in one place, and everything stays private on your own device.

## How to open it

**Double-click `index.html`** in this folder. It opens in your web browser (Chrome or Edge work best). That's it — no installing, no account, no internet needed.

## 📱 Put it on your Android phone (install as an app)

Style Studio is now an installable app (a "PWA"): it gets its own icon on your home screen, opens full-screen with no browser bars, and works offline.

Its web address is **https://suzy-qt-py.github.io/style-studio/** (see *Hosting* below). On your phone:

1. Open **Chrome** and go to the Style Studio web address.
2. Tap **⬇ Install** at the top of the app, or Chrome's **⋮ menu → Add to Home screen → Install**.
3. Find the **Style Studio** icon on your home screen and open it from there from now on.

**Your closet does not move by itself.** Each phone or computer keeps its own closet. To move it: on the PC open **🌸 You → Backup & move → 💾 Save backup**, send the file to your phone (email it to yourself or put it in Google Drive), then on the phone tap **📂 Restore backup** and pick that file.

### Phone extras
- **📸 Take photo** opens the camera directly; **🖼 From gallery** picks existing photos. The colour analysis has **🤳 Take a selfie**.
- The phone's **back** gesture closes an open sheet instead of leaving the app.
- Long-press the app icon for shortcuts: *Add clothes* and *Suggest an outfit*.
- Save a backup now and then. If the app is uninstalled or Chrome's site data is cleared, the closet goes with it.

### Hosting
The app is a folder of plain files, hosted free on GitHub Pages from the public repo github.com/suzy-qt-py/style-studio. To publish a change, the changed files must be uploaded to that repo (ask Claude). After changing any app file, bump the `VERSION` line at the top of `sw.js` (for example `v1` → `v2`) so phones fetch the update. Phones pick up a new version the second time the app is opened after it goes online.

> `dev-server.ps1` is a helper Claude uses for testing — you can ignore it.

## What each tab does

- **👚 Closet** — all your clothes as photo cards, filterable by category. Each card shows the item's colour and (once you've done your colour analysis) whether that colour flatters you. The **🧹 Cleanse** button sorts everything into *Keep / Think it over / Let go* with reasons — your personal wardrobe cleansing service.
- **✨ Outfits** — build outfit collages by dragging your real clothes onto a board, or hit **🎲 Suggest** and let the app propose combinations that work with your colour palette.
- **📷 Add** — two ways in:
  - *One photo per item* — pick photos, each becomes a closet item (background removed automatically).
  - *Many items in one photo* — lay several clothes on your bed or floor, take **one** photo, and the app finds and cuts out each item separately. You can adjust the boxes before cutting.
- **🌸 You** — your personal profile: style words, body shape (from measurements or just pick one), and **colour analysis**: upload a photo of yourself, tap your skin, hair and eyes, and the app estimates your colour season with your best colours, neutrals, and ones to go easy on. There's also a shopping guide showing what's missing from your closet and which colours to buy it in.

## Tips for best results

- **Batch photos:** plain background (white bedsheet is perfect), good daylight, items not touching each other.
- **Colour analysis selfie:** natural daylight, no filters, no heavy makeup.
- If item detection grabs too much or too little, move the **sensitivity** slider and press **Re-detect**.

## Good to know

- Everything is stored in the browser on this device only. Nothing is uploaded anywhere.
- Because of that: if you clear your browser data, the closet empties too. (A future version would add proper accounts and backup.)
- The colour analysis is a friendly estimate, not a professional consultation — but it's consistent, and it powers the closet badges, cleanse verdicts, outfit suggestions and shopping guide.

## What a "real app" version would add later

Play Store packaging, accounts and automatic cloud backup, sharper AI cut-outs, weather-aware outfit suggestions, and wear-tracking reminders. This prototype is for proving the idea and refining what feels right.
