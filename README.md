# Strut

Scan yourself with your camera, dress a 3D avatar in clothes from any online store, and send it down a runway to strut and pose.

Built with Next.js 15 (App Router), React 19, Tailwind CSS v4, shadcn/ui styling (zinc, dark), Geist, three.js and MediaPipe Pose.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. Browsers allow the camera on `localhost` and on any HTTPS site.

### Scanning from your phone while running locally

Phones only allow the camera on `https://` addresses, so start the app with:

```bash
npm run dev:phone
```

Then open `https://<your Mac's network address>:3000` on your phone (the address Next.js prints next to "Network") and accept the "not private" warning. The first run creates a local certificate in `certificates/` and may ask for your password. Chrome on Android works reliably this way; Safari on iPhone may still block the camera, so use the deployed Vercel link there.

## Deploy

Push to GitHub and import the repo on [Vercel](https://vercel.com/new). No environment variables are needed for this version. The two API routes run as Node.js serverless functions.

## What's in it

| Feature | How it works |
| --- | --- |
| **Live body scan** | `getUserMedia` camera feed with MediaPipe Pose tracking drawn over it. Strut tells you when your whole body is in frame and captures automatically after a short countdown. |
| **Auto-placed points** | The captured frame (or an uploaded photo) runs through the pose model to place head, shoulder, hip and feet markers. You can drag or arrow-key any marker. |
| **Avatar from scan** | Shoulder, hip and leg ratios plus your height set the avatar's proportions. Skin tone is sampled from your face. Sliders fine-tune everything. |
| **Store links** | Paste a product link. `/api/product` fetches the page server-side and reads its schema.org Product data (JSON-LD) or Open Graph tags for name, photo, price and colour. `/api/image` proxies the photo so the browser can read its colours. |
| **Garments** | Eleven garment types are generated to fit the avatar's measurements, coloured from the product photo, with optional fabric patterns or the photo printed on the front. |
| **Runway and poses** | Procedural walk cycle with adjustable pace and hip sway, an end-of-runway pose, a turn, and seven standalone poses. Camera presets, three stages and a "Save photo" button. |

Your body settings, outfit and added pieces are saved in the browser (localStorage).

## Project layout

```
src/
  app/
    page.tsx                 the studio
    api/product/route.ts     reads a product page → JSON
    api/image/route.ts       image proxy for colour matching
  components/
    studio/                  stage, body, wardrobe, motion panels, scan dialog
    ui/                      shadcn-style primitives
  lib/
    strut/engine.ts          three.js scene, camera, render loop
    strut/avatar.ts          parametric body, hair and garment geometry
    strut/motion.ts          poses and the walk cycle
    strut/scan.ts            MediaPipe loading, landmarks → body proportions
    strut/fabric.ts          fabric textures, colour extraction
    product.ts               JSON-LD / Open Graph parser
    safe-fetch.ts            server fetch with SSRF guards
```

## Notes and limits

- **Store pages:** some marketplaces block automated requests or load product data only with JavaScript. When reading a link fails, add the product photo by hand. The rest of the flow still works. Check each store's terms before relying on it heavily.
- **Pose model:** the MediaPipe WASM runtime and model load from jsDelivr and Google's model storage on first use (about 9 MB). The version in `src/lib/strut/scan.ts` must match `@mediapipe/tasks-vision` in `package.json`.
- **Server fetches:** `safe-fetch.ts` blocks private and loopback addresses, re-checks every redirect, and caps size and time. It doesn't defend against DNS rebinding between the check and the fetch. Add an egress allowlist if you run this somewhere sensitive.
- **Realism:** the avatar is a stylised parametric mannequin and garments are generated shapes, not the product's real 3D model.

## Roadmap

1. ~~Hosted app with live camera and auto-detect~~
2. ~~Read product details from a link~~
3. Photo-real try-on: send your photo and the garment to a try-on API (FASHN, or a model on fal.ai) behind a server route with your API key
4. Runway video: animate the try-on image with an image-to-video model
5. Swap the mannequin for an SMPL-based body (e.g. Meshcapade) with motion-capture animation
6. Accounts and a synced wardrobe (Supabase)
7. Browser extension: a "Try on in Strut" button on product pages
