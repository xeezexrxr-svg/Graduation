# ClearView Phone

The mobile ClearView website, designed for readers with dyslexia. It shares its detection model and design with the desktop app in the project root.

## What it does

- Uses the phone's rear camera or photo picker to capture one image. A live tip says when the picture is too dark or blurry; with **Auto photo** on, the photo is taken by itself once the picture stays sharp. Light, zoom and tap-to-focus appear where the phone offers them to websites (mostly Android Chrome). A blurry or dark photo isn't sent automatically: the app says what to fix, and Identify object stays available to try it anyway.
- Provides a separate Text scanner screen from the three-line feature menu, with its own camera capture and photo picker.
- Scans full-page English and Traditional Chinese text locally in the browser, then lets users edit or select recognized text to copy or read aloud with the current word highlighted when the browser reports speech boundaries.
- Finds every object in the photo on the phone itself, with two detectors running in the browser through ONNX Runtime Web: ClearView's everyday-object model (`public/models/clearview-detector.onnx`, YOLOE built from the project's `vocabulary.txt`) and YOLO26 (`public/models/yolo26n.onnx`), which corrects it on the 80 objects YOLO26 knows well. The largest object that isn't a person is treated as the closest.
- Sends the closest object's crop to a Pages Function, which asks Cloudflare Workers AI's Moondream 3.1 model for a free-form description of it and to read visible label text (including Traditional Chinese) and infer a product from the readable label. If that fails, the on-device name is shown instead.
- **Not right? Try again** sends the whole photo to a slower, stronger model (Qwen 3.8, up to a minute). If the scan is still running when a new photo is taken, its late answer is dropped instead of being shown under the new photo.
- **Read the label** (after a scan) reads every word on the product's label: a sharper copy of the photo (2048 px) goes to Qwen 3.8 (no thinking step, image detail high, answer in short tagged lines), and the result becomes the label itself: the main words big, an Important list (brand, type, size, dates, dose, allergens, warnings), the nutrition table (營養標示 / Nutrition Facts) as a table, a "Check this yourself" note, and all other words folded away. At the same time a second, separate Qwen read copies every line of the label as plain text, and everything is checked against it: a date, dose or size whose number (decimal point included) it did not read the same way is left out; a nutrition value it did not read in the same row shows **?** ("not sure" aloud); a table with no confirmed number is left out; a word it did not read the same way gets a dotted underline. If the check does not come back within 35 seconds, every number is hidden and the reader is asked to try again; a read stuck in Cloudflare's queue for 10 seconds is sent again and the first answer wins. Shelf price tags are ignored, and allergens come only from a printed allergen line. The label is read in two parts at the same time: the important part (main words, facts, nutrition table) shows first, usually in 4–10 seconds even on a long label, and all the other words fill into the folded section when they arrive. Under the result, one **Better photo** tip says what would help (tilt away from shine, move what covers the label, turn a sideways label upright, move back, move closer, or use **Add another side**). **Add another side** reads a photo of another side of the same product and merges it in (facts from either side, a missing date filled in); a photo of a different product is not merged. A line stuck in a loop (the same 40 characters twice) is left out, and a line mostly not confirmed is shown apart under "Not double-checked". About US$0.008 per read. Test results: `evaluation/label-test/`.
- The result starts with the name in a sentence that sounds right aloud ("This is an apple.", "These are scissors.", "This is bread."). Tap any word to hear it on its own. **Recent scans** keeps this visit's results in memory only (nothing is saved).
- Shows the generated item description and any product identification based on the label text, then reads the result aloud using the browser's built-in speech synthesis, with sentence and current-word highlighting when the browser reports speech boundaries.
- **Ruler view** on the Read a page screen: a reading ruler keeps your place one line (or 2–3 lines) at a time and fades the rest of the page. Move it by tapping a line, the Previous/Next line buttons, or the arrow keys. Read all starts from the ruler's line, and the ruler follows the voice while the sentence (highlighter yellow) and word (solid blue) are highlighted.
- Reading preferences offer six background tints, three fonts (Atkinson Hyperlegible, Lexend, OpenDyslexic), text size, letter spacing, line spacing, speech speed, voice, automatic read-aloud of each result, and the reading ruler (off or 1–3 lines; other lines clear, faded or almost hidden); all are remembered on the device.
- Does not save photos. The closest object's crop is sent to Cloudflare for a description; the whole photo is sent when no object was found or the closest box is under 10% of the photo (usually a sign the detector missed the real object).

The website needs HTTPS for camera access and clipboard access, so use the deployed Cloudflare Pages URL on your phone. The photo picker remains available when camera access is denied or unavailable.

**Read a page** has two readers. **Online (more accurate, the default)** sends the page photo (at most 2400 px) to `/api/identify?page=1`, where two separately worded Qwen 3.8 reads copy the page; words they disagree on are listed under the text to check on the page, a line stuck in a loop is left out, and pinyin / 注音 printed beside the characters is left out. On the test pages it got 99–100% of characters right (the on-phone reader: 86–100%, and it could not read a pinyin story book). **This phone (private)** keeps the photo on the phone and is used automatically when the online reader can't be reached. The on-phone text scanner uses Tesseract.js in the browser to recognize English and Traditional Chinese. Open it from the three-line menu; its camera and photo picker are separate from object scanning. Its OCR models are downloaded on first use and cached by the browser; the selected image is processed on-device and is not uploaded for text scanning. Object identification still sends the image to Cloudflare Workers AI.

## Deploy to Cloudflare Pages

1. Push this repository to a Git provider connected to Cloudflare, or use the Cloudflare Pages dashboard to create a project from this repository.
2. Set the Pages project root directory to `phone-web`.
3. Use `public` as the build output directory. There is no build command.
4. The Workers AI binding is configured as `ai.binding: "AI"` in `wrangler.jsonc`. Commit and push that configuration so Cloudflare deploys it with the Pages project.
5. Open the deployed `*.pages.dev` address on your phone and allow camera access. The phone and computer should be using the same public HTTPS site.

The Pages Function is `functions/api/identify.js`; its `/api/identify` endpoint uses Cloudflare Workers AI's Moondream 3.1 model for object identification and English/Traditional Chinese label reading (LLaVA was retired on 2026-11-20). OCR failures do not block object identification. Product identification is inferred from the recognized text and can still be wrong. The Wrangler configuration file is the source of truth for this Pages project's settings, including the Workers AI binding.

### Cost protection

Every call to `/api/identify` uses Workers AI quota, so the endpoint only answers ClearView itself: browser requests must come from this site, and other callers (the desktop app) must send an `X-ClearView-Client` header. That stops other websites and casual scripts, but a determined person could still copy the header. Cloudflare's Rate Limiting binding isn't available to Pages Functions, so as the real backstop:

1. The free plan allows 10,000 Workers AI "neurons" a day (reset at 00:00 UTC, 08:00 Taiwan). No Cloudflare alert for that daily allowance was found, so `.github/workflows/usage-alert.yml` checks today's use every hour and fails (GitHub then emails the repo owner) at 8,000 or if the check itself breaks. It needs two repository secrets: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_ANALYTICS_TOKEN` (a token with only Account Analytics: Read). When the allowance is used up, the app tells readers it works again at 8:00 (Taiwan time).
2. If you add a custom domain to the site, also add a **Security → WAF → Rate limiting rule** for `POST /api/identify` (for example 20 requests per minute per IP).

The endpoint also limits image uploads to 4 MB and accepts only JPEG, PNG, and WebP.

## Local preview

Install Node.js, then from this directory run:

```sh
npx wrangler pages dev public
```

This serves the static site and Pages Function locally. For local scans, start Wrangler with `npx wrangler pages dev public --ai AI`; Workers AI usage may incur charges.

## Limitations

- Browser camera and speech features vary by phone and browser.
- Text recognition works best with a sharp, upright, evenly lit page; proofread OCR results. Selecting text works in the editable recognized-text area, and the browser reads the selected passage or all text. Text size and letter spacing apply to both the scanner text and object description; speech speed can be changed during playback; reading restarts from the last word reported by the browser once the slider is let go.
- Read-aloud switches voice for each run of Chinese and English writing, even mid-sentence, because an English voice silently skips Chinese characters. Chinese is read with a 繁體中文 voice when the device has one; if it has none, a message explains how to add one. Some online voices (such as Google's) don't report individual words, so long text is read in sentence-sized pieces and the highlight moves sentence by sentence; this also keeps clear of Chrome cutting those voices off after about 15 seconds.
- Recognition is an AI estimate and can be wrong, especially for small, obscured, or unusual objects.
- Read the label marks words the two reads disagree on, but two reads by the same model can share a mistake, and a correct word is sometimes marked when the second read got it wrong. Small print is sometimes skipped.
- Cloudflare Workers AI usage may be subject to account limits or charges.
- The on-device detector knows the 175 objects in `vocabulary.txt`; anything else can only be named by the cloud description of the closest object. See the main README to add objects.
- The two model files (about 21 MB together) download on first use, then the browser caches them.
- When the cloud can't name the object and the on-device detector is less than 60% sure, the result says "This might be …" and suggests another angle.

## Tests

From this folder, run `node --test` (Node.js 20 or newer).
