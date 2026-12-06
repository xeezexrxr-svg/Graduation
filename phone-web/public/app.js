"use strict";

const MAX_IMAGE_SIDE = 1280;
const MAX_OCR_IMAGE_SIDE = 2400;
// "Read the label" gets a sharper copy of the photo, so small print stays readable.
const LABEL_IMAGE_SIDE = 2048;
const JPEG_QUALITY = 0.82;
// Below this on-device confidence, a name is presented as a guess ("might be").
const UNSURE_BELOW = 0.6;

const menuToggle = document.querySelector("#menuToggle");
const featureMenu = document.querySelector("#featureMenu");
const screenLinks = document.querySelectorAll("[data-screen-target]");
const cameraButton = document.querySelector("#cameraButton");
const photoButton = document.querySelector("#photoButton");
const photoInput = document.querySelector("#photoInput");
const scanButton = document.querySelector("#scanButton");
const cameraVideo = document.querySelector("#cameraVideo");
const photoPreview = document.querySelector("#photoPreview");
const cameraPlaceholder = document.querySelector("#cameraPlaceholder");
const cameraTip = document.querySelector("#cameraTip");
const captureCanvas = document.querySelector("#captureCanvas");
const scanStatus = document.querySelector("#scanStatus");
const resultContent = document.querySelector("#resultContent");
const readButton = document.querySelector("#readButton");
const stopButton = document.querySelector("#stopButton");
const textCameraButton = document.querySelector("#textCameraButton");
const textCameraVideo = document.querySelector("#textCameraVideo");
const textPhotoPreview = document.querySelector("#textPhotoPreview");
const textCameraPlaceholder = document.querySelector("#textCameraPlaceholder");
const textPhotoInput = document.querySelector("#textPhotoInput");
const scanTextButton = document.querySelector("#scanTextButton");
const textPhotoButton = document.querySelector("#textPhotoButton");
const textScanActions = document.querySelector("#textScanActions");
const readTextButton = document.querySelector("#readTextButton");
const copyTextButton = document.querySelector("#copyTextButton");
const recognizedText = document.querySelector("#recognizedText");
const textReadingPreview = document.querySelector("#textReadingPreview");
const textScanStatus = document.querySelector("#textScanStatus");
const textUnsure = document.querySelector("#textUnsure");
const fontSizeInput = document.querySelector("#fontSize");
const letterSpacingInput = document.querySelector("#letterSpacing");
const speechRateInput = document.querySelector("#speechRate");
const voiceChoice = document.querySelector("#voiceChoice");
const rulerViewButton = document.querySelector("#rulerViewButton");
const rulerControls = document.querySelector("#rulerControls");
const rulerPrevButton = document.querySelector("#rulerPrevButton");
const rulerNextButton = document.querySelector("#rulerNextButton");
const rulerLinesInput = document.querySelector("#rulerLines");
const rulerAwayInput = document.querySelector("#rulerAway");
const cameraView = document.querySelector("#cameraView");
const textCameraView = document.querySelector("#textCameraView");
const textCameraTip = document.querySelector("#textCameraTip");
const autoCaptureInput = document.querySelector("#autoCapture");
const retryButton = document.querySelector("#retryButton");
const labelButton = document.querySelector("#labelButton");
const sideButton = document.querySelector("#sideButton");
const sideInput = document.querySelector("#sideInput");
const historyCard = document.querySelector("#historyCard");
const historyList = document.querySelector("#historyList");
const lineSpacingInput = document.querySelector("#lineSpacing");
const readingFontInput = document.querySelector("#readingFont");
const autoReadInput = document.querySelector("#autoRead");

let cameraStream = null;
let textCameraStream = null;
let textCameraRequestId = 0;
let selectedImage = null;
let labelImage = null; // the same photo, sharper, for "Read the label"
let selectedImageUrl = null;
let textSelectedImage = null;
let textSelectedImageUrl = null;
let currentDescription = "";
let wordElements = [];
let activeWord = null;
let textPreviewWords = [];
let pageMarks = null; // { text, unsure: [[from, to]] } from the last online page read
let activeTextPreviewWord = null;
let speechVoices = [];
let textOcrWorkerPromise = null;
let textOcrWorkerLanguage = null;
// Text-reader language files for each choice. English is always included because
// Chinese pages often contain English words and numbers. Reading a page with the
// wrong kind of Chinese costs about 20 points of accuracy (evaluation, 2026-11-22).
const OCR_LANGUAGES = {
  eng: { codes: ["eng"], name: "English" },
  chi_tra: { codes: ["eng", "chi_tra"], name: "Traditional Chinese" },
  chi_sim: { codes: ["eng", "chi_sim"], name: "Simplified Chinese" },
};
let textScanInProgress = false;
let activeSpeechMode = null;
let activeSpeechState = null;
let speechRequestId = 0;
let rulerView = false;
let rulerLines = [];
let rulerIndex = 0;
let rulerParts = null;
let stopCameraWatch = null;
let stopTextCameraWatch = null;
// The last scan of the current photo, so "Not right? Try again" can look again.
let lastScan = null;
// Counts scans and photo changes. A scan that finishes after a newer photo or
// scan (a slow "Try again", then a new photo) drops its answer instead of
// showing it under the wrong photo.
let scanRun = 0;
// Results from this visit, newest first. Kept in memory only, never saved.
const recentScans = [];
const RECENT_SCANS_KEPT = 10;

// Short built-in descriptions, shared with the desktop app. Used when the cloud
// can't describe the object; until the file loads, a general sentence is used.
let descriptions = {};
fetch("/object_descriptions.json")
  .then((response) => (response.ok ? response.json() : {}))
  .then((loaded) => {
    descriptions = Object.fromEntries(
      Object.entries(loaded).map(([name, text]) => [name.trim().toLowerCase(), text]),
    );
  })
  .catch((error) => console.error("Could not load object descriptions", error));

function setStatus(message, kind = "info") {
  scanStatus.textContent = message;
  scanStatus.dataset.kind = kind;
}

function setTextScanStatus(message, kind = "info") {
  textScanStatus.textContent = message;
  textScanStatus.dataset.kind = kind;
}

function updateTextScanControls() {
  scanTextButton.disabled = textScanInProgress || !textSelectedImage;
  textCameraButton.disabled = textScanInProgress;
  textPhotoButton.disabled = textScanInProgress;
  const hasText = Boolean(recognizedText.value.trim());
  const isReadingText = activeSpeechMode === "text";
  // The buttons only appear once there is text to act on.
  textScanActions.hidden = !hasText && !rulerView;
  readTextButton.disabled = !("speechSynthesis" in window);
  if (isReadingText) readTextButton.textContent = "Stop";
  else if (rulerView) readTextButton.textContent = "Read from this line";
  else readTextButton.textContent = hasWordsSelected() ? "Read selected words" : "Read all aloud";
  copyTextButton.textContent = hasWordsSelected() ? "Copy selected" : "Copy all";
}

// While reading, the box's selection is just the highlighted word, and in
// ruler view the box is hidden, so neither counts as the user's selection.
function hasWordsSelected() {
  return activeSpeechMode !== "text"
    && !rulerView
    && recognizedText.selectionStart !== recognizedText.selectionEnd;
}

function closeFeatureMenu() {
  featureMenu.hidden = true;
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open feature menu");
}

function showAppScreen(screenId) {
  const screens = document.querySelectorAll(".app-screen");
  // Reading aloud stops when the screen changes: its Stop button would be out of sight.
  if (document.getElementById(screenId)?.hidden) stopReading();
  for (const screen of screens) {
    screen.hidden = screen.id !== screenId;
  }
  for (const link of screenLinks) {
    if (link.dataset.screenTarget === screenId && link.matches("button")) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  if (screenId === "objectReaderScreen") {
    stopTextCamera();
  } else {
    stopCamera();
  }
  closeFeatureMenu();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function releaseSelectedImage() {
  if (selectedImageUrl) {
    URL.revokeObjectURL(selectedImageUrl);
    selectedImageUrl = null;
  }
}

function showSelectedImage(blob, sharper = blob) {
  releaseSelectedImage();
  selectedImage = blob;
  labelImage = sharper;
  selectedImageUrl = URL.createObjectURL(blob);
  photoPreview.src = selectedImageUrl;
  photoPreview.hidden = false;
  cameraVideo.hidden = true;
  cameraPlaceholder.hidden = true;
  scanRun += 1;
  scanButton.disabled = false;
  scanButton.textContent = "Identify object";
  lastScan = null;
  retryButton.hidden = true;
  retryButton.disabled = false;
  labelButton.hidden = true;
  labelButton.disabled = false;
  sideButton.hidden = true;
}

// Light, zoom and tap-to-focus, on phones whose camera offers them to websites
// (mostly Android Chrome; iPhones offer none, so the controls stay hidden there).
function attachCameraTools(view, video, stream) {
  const track = stream.getVideoTracks()[0];
  const offers = track?.getCapabilities?.() || {};
  const tools = view.querySelector(".camera-tools");
  const torch = tools.querySelector('[data-tool="torch"]');
  const zoomControl = tools.querySelector(".camera-zoom");
  const zoom = zoomControl.querySelector("input");
  const ring = view.querySelector(".focus-ring");
  const setting = (constraint) => track.applyConstraints({ advanced: [constraint] });

  torch.hidden = !offers.torch;
  torch.setAttribute("aria-pressed", "false");
  torch.textContent = "Light on";
  torch.onclick = async () => {
    const on = torch.getAttribute("aria-pressed") !== "true";
    try {
      await setting({ torch: on });
      torch.setAttribute("aria-pressed", String(on));
      torch.textContent = on ? "Light off" : "Light on";
    } catch (error) {
      console.warn("Could not switch the light", error);
    }
  };

  zoomControl.hidden = !offers.zoom;
  if (offers.zoom) {
    zoom.min = offers.zoom.min;
    zoom.max = offers.zoom.max;
    zoom.step = offers.zoom.step || 0.1;
    zoom.value = track.getSettings().zoom ?? offers.zoom.min;
    zoom.oninput = () => setting({ zoom: Number(zoom.value) }).catch(() => {});
  }
  tools.hidden = torch.hidden && zoomControl.hidden;

  const focusModes = Array.isArray(offers.focusMode) ? offers.focusMode : [];
  ring.hidden = true;
  video.onclick = async (event) => {
    if (!focusModes.length || !video.videoWidth) return;
    // The video is shown whole ("contain"), so leave out the bars around it.
    const box = video.getBoundingClientRect();
    const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
    const shownWidth = video.videoWidth * scale;
    const shownHeight = video.videoHeight * scale;
    const x = (event.clientX - box.left - (box.width - shownWidth) / 2) / shownWidth;
    const y = (event.clientY - box.top - (box.height - shownHeight) / 2) / shownHeight;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    try {
      await setting({
        pointsOfInterest: [{ x, y }],
        focusMode: focusModes.includes("single-shot") ? "single-shot" : focusModes[0],
      });
      ring.style.left = `${event.clientX - box.left}px`;
      ring.style.top = `${event.clientY - box.top}px`;
      ring.hidden = false;
      setTimeout(() => { ring.hidden = true; }, 900);
    } catch (error) {
      console.warn("This camera can't focus on a tapped point", error);
    }
  };
}

function hideCameraTools(view, video) {
  view.querySelector(".camera-tools").hidden = true;
  view.querySelector(".focus-ring").hidden = true;
  video.onclick = null;
}

// While the camera is on, checks the picture a few times a second with the same
// blur and dark test as a taken photo, and says what to fix. With onSteady, calls
// it once the picture has stayed sharp for about two seconds (auto photo).
const LIVE_CHECK_MS = 400;
const SHARP_CHECKS_BEFORE_PHOTO = 5;
const LIVE_TIPS = {
  dark: "Too dark. Add light.",
  blurry: "Hold still. Keep it in the frame.",
};

function watchCamera(video, tip, sharpTip, onSteady = null) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let sharpChecks = 0;
  const timer = setInterval(() => {
    if (!video.videoWidth || document.hidden) return;
    const scale = PHOTO_CHECK_SIDE / Math.max(video.videoWidth, video.videoHeight);
    canvas.width = Math.max(3, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(3, Math.round(video.videoHeight * scale));
    context.imageSmoothingQuality = "high";
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const problem = photoProblem(pixels, canvas.width, canvas.height);
    sharpChecks = problem ? 0 : sharpChecks + 1;
    const message = problem ? LIVE_TIPS[problem] : onSteady ? "Sharp. Hold still, taking the photo…" : sharpTip;
    if (tip.textContent !== message) tip.textContent = message;
    if (onSteady && sharpChecks >= SHARP_CHECKS_BEFORE_PHOTO) {
      clearInterval(timer);
      onSteady();
    }
  }, LIVE_CHECK_MS);
  return () => clearInterval(timer);
}

// Also re-run when Auto photo is switched while the camera is on.
function watchObjectCamera() {
  stopCameraWatch?.();
  stopCameraWatch = watchCamera(
    cameraVideo,
    cameraTip,
    "Sharp. Tap Capture photo.",
    autoCaptureInput.checked ? capturePhoto : null,
  );
}

function stopCamera() {
  stopCameraWatch?.();
  stopCameraWatch = null;
  hideCameraTools(cameraView, cameraVideo);
  if (cameraStream) {
    for (const track of cameraStream.getTracks()) {
      track.stop();
    }
    cameraStream = null;
  }
  cameraVideo.srcObject = null;
  cameraVideo.hidden = true;
  cameraTip.hidden = true;
  cameraButton.textContent = "Start camera";
  if (!selectedImage) {
    cameraPlaceholder.hidden = false;
  }
}

async function startCamera() {
  if (cameraStream) {
    stopCamera();
    if (!selectedImage) {
      cameraPlaceholder.hidden = false;
    }
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("Camera access is not available in this browser. Choose a photo instead.", "error");
    photoInput.click();
    return;
  }
  try {
    stopCamera();
    releaseSelectedImage();
    selectedImage = null;
    labelImage = null;
    scanRun += 1;
    scanButton.disabled = true;
    scanButton.textContent = "Identify object";
    cameraPlaceholder.hidden = true;
    photoPreview.hidden = true;
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        // Bigger than the 1280 px scan photo, so "Read the label" gets a sharp copy.
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
    cameraVideo.srcObject = cameraStream;
    cameraVideo.hidden = false;
    cameraTip.hidden = false;
    cameraButton.textContent = "Capture photo";
    await cameraVideo.play();
    attachCameraTools(cameraView, cameraVideo, cameraStream);
    watchObjectCamera();
    setStatus(autoCaptureInput.checked
      ? "Camera ready. Hold one item still and the photo is taken by itself."
      : "Camera ready. Center one item, then capture it.", "success");
  } catch (error) {
    stopCamera();
    cameraPlaceholder.hidden = false;
    const message = error.name === "NotAllowedError"
      ? "Camera permission was denied. Allow access in your browser settings or choose a photo."
      : "Could not start the camera. Choose a photo or check your browser's camera permission.";
    setStatus(message, "error");
  }
}

function canvasToJpeg(canvas, quality = JPEG_QUALITY) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Could not prepare that image."));
      }
    }, "image/jpeg", quality);
  });
}

async function captureVideoJpeg(video, maxSide, quality) {
  const scale = Math.min(
    1,
    maxSide / Math.max(video.videoWidth, video.videoHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("This browser could not prepare the camera image.");
  }
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas, quality);
}

async function capturePhoto() {
  if (!cameraStream || !cameraVideo.videoWidth || !cameraVideo.videoHeight) {
    setStatus("Wait for the camera preview, then try capturing again.", "error");
    return;
  }
  try {
    const image = await captureVideoJpeg(cameraVideo, MAX_IMAGE_SIDE, JPEG_QUALITY);
    const sharper = await captureVideoJpeg(cameraVideo, LABEL_IMAGE_SIDE, 0.9);
    showSelectedImage(image, sharper);
    stopCamera();
  } catch (error) {
    setStatus(error.message, "error");
    return;
  }
  await checkThenScan();
}

const PHOTO_PROBLEMS = {
  blurry: "This photo looks blurry. Hold still and take it again.",
  dark: "This photo is too dark. Add light and take it again.",
};

// A new photo is identified straight away, unless it's clearly unusable; then
// Identify object stays available to try it anyway.
async function checkThenScan() {
  const problem = await checkPhoto(selectedImage).catch(() => null);
  if (problem) {
    setStatus(PHOTO_PROBLEMS[problem], "warning");
    return;
  }
  await scanImage();
}

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const imageUrl = URL.createObjectURL(blob);
    image.onload = () => {
      URL.revokeObjectURL(imageUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      reject(new Error("That photo could not be opened. Try another image."));
    };
    image.src = imageUrl;
  });
}

async function preparePhoto(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setStatus("Choose an image file to scan.", "error");
    return;
  }
  setStatus("Preparing photo…");
  try {
    const image = await loadImage(file);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    captureCanvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    captureCanvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = captureCanvas.getContext("2d");
    if (!context) {
      throw new Error("This browser could not prepare that photo.");
    }
    context.drawImage(image, 0, 0, captureCanvas.width, captureCanvas.height);
    const scanPhoto = await canvasToJpeg(captureCanvas);
    const labelScale = Math.min(1, LABEL_IMAGE_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    captureCanvas.width = Math.max(1, Math.round(image.naturalWidth * labelScale));
    captureCanvas.height = Math.max(1, Math.round(image.naturalHeight * labelScale));
    context.drawImage(image, 0, 0, captureCanvas.width, captureCanvas.height);
    showSelectedImage(scanPhoto, await canvasToJpeg(captureCanvas, 0.9));
    stopCamera();
  } catch (error) {
    setStatus(error.message, "error");
    return;
  } finally {
    photoInput.value = "";
  }
  await checkThenScan();
}

function releaseTextSelectedImage() {
  if (textSelectedImageUrl) {
    URL.revokeObjectURL(textSelectedImageUrl);
    textSelectedImageUrl = null;
  }
}

function showTextSelectedImage(image) {
  releaseTextSelectedImage();
  textSelectedImage = image;
  textSelectedImageUrl = URL.createObjectURL(image);
  textPhotoPreview.src = textSelectedImageUrl;
  textPhotoPreview.hidden = false;
  textCameraVideo.hidden = true;
  textCameraPlaceholder.hidden = true;
  updateTextScanControls();
}

function stopTextCamera() {
  textCameraRequestId += 1;
  stopTextCameraWatch?.();
  stopTextCameraWatch = null;
  hideCameraTools(textCameraView, textCameraVideo);
  textCameraTip.hidden = true;
  if (textCameraStream) {
    for (const track of textCameraStream.getTracks()) {
      track.stop();
    }
    textCameraStream = null;
  }
  textCameraVideo.srcObject = null;
  textCameraVideo.hidden = true;
  textCameraButton.textContent = "Start camera";
  if (!textSelectedImage) {
    textCameraPlaceholder.hidden = false;
  }
}

async function startTextCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setTextScanStatus("Camera access is not available in this browser. Choose a photo instead.", "error");
    textPhotoInput.click();
    return;
  }
  try {
    stopTextCamera();
    const requestId = textCameraRequestId;
    releaseTextSelectedImage();
    textSelectedImage = null;
    textPhotoPreview.hidden = true;
    textCameraPlaceholder.hidden = true;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
    if (requestId !== textCameraRequestId || document.querySelector("#textScannerScreen").hidden) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return;
    }
    textCameraStream = stream;
    textCameraVideo.srcObject = textCameraStream;
    textCameraVideo.hidden = false;
    textCameraButton.textContent = "Capture page";
    await textCameraVideo.play();
    attachCameraTools(textCameraView, textCameraVideo, textCameraStream);
    textCameraTip.hidden = false;
    stopTextCameraWatch = watchCamera(textCameraVideo, textCameraTip, "Sharp. Tap Capture page.");
    updateTextScanControls();
    setTextScanStatus("Camera ready. Frame the page, then capture it.", "success");
  } catch (error) {
    stopTextCamera();
    const message = error.name === "NotAllowedError"
      ? "Camera permission was denied. Allow access in your browser settings or choose a photo."
      : "Could not start the camera. Choose a photo or check your browser's camera permission.";
    setTextScanStatus(message, "error");
  }
}

// A real still photo instead of a video frame, where the phone offers one to
// websites (mostly Android Chrome): full resolution and the camera's own focus.
// On a test page this read 繁體中文 about 2 points better (93.8% → 95.7%).
// Returns null, so the video frame is used, when stills aren't offered, take
// over 4 seconds, or come back turned differently from the preview.
const STILL_PHOTO_TIMEOUT_MS = 4000;

async function captureStillJpeg(stream, video, maxSide, quality) {
  const track = stream?.getVideoTracks()[0];
  if (!track || !("ImageCapture" in window)) return null;
  try {
    const still = await Promise.race([
      new ImageCapture(track).takePhoto(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("still photo timed out")), STILL_PHOTO_TIMEOUT_MS)),
    ]);
    const image = await loadImage(still);
    const stillPortrait = image.naturalHeight > image.naturalWidth;
    const previewPortrait = video.videoHeight > video.videoWidth;
    if (!image.naturalWidth || stillPortrait !== previewPortrait) return null;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasToJpeg(canvas, quality);
  } catch (error) {
    console.warn("No still photo; using the video frame", error);
    return null;
  }
}

async function captureTextPhoto() {
  if (!textCameraStream || !textCameraVideo.videoWidth || !textCameraVideo.videoHeight) {
    setTextScanStatus("Wait for the camera preview, then try capturing again.", "error");
    return;
  }
  // A still photo can take a moment; a second tap meanwhile would capture twice.
  textCameraButton.disabled = true;
  try {
    setTextScanStatus("Capturing a high-resolution page photo…");
    const image = await captureStillJpeg(textCameraStream, textCameraVideo, MAX_OCR_IMAGE_SIDE, 0.9)
      || await captureVideoJpeg(textCameraVideo, MAX_OCR_IMAGE_SIDE, 0.9);
    showTextSelectedImage(image);
    stopTextCamera();
    setTextScanStatus("Page photo ready. Choose Scan text to recognize it.", "success");
  } catch (error) {
    setTextScanStatus(error.message || "Could not capture the page photo.", "error");
  } finally {
    updateTextScanControls();
  }
}

function prepareTextPhoto(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setTextScanStatus("Choose an image file to scan.", "error");
    textPhotoInput.value = "";
    return;
  }
  stopTextCamera();
  showTextSelectedImage(file);
  setTextScanStatus("Photo ready. Choose Scan text to recognize it.", "success");
  textPhotoInput.value = "";
}

function splitIntoWords(text) {
  return [...text.matchAll(READING_WORD)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
  }));
}

function sentenceRangeAt(text, index) {
  const pattern = /[^.!?。！？\n]+[.!?。！？]*|[.!?。！？]+/gu;
  for (const match of text.matchAll(pattern)) {
    if (match.index <= index && index < match.index + match[0].length) {
      return { start: match.index, end: match.index + match[0].length };
    }
  }
  return { start: 0, end: text.length };
}

// Wraps text in sentence and word spans so read-aloud can highlight them.
// Chinese characters count as separate words (Chinese voices report them one by
// one). Appends to `parent` and returns the words with their elements.
const READING_WORD = /\p{Script=Han}|[\p{L}\p{N}_]+(?:['’][\p{L}\p{N}_]+)*/gu;

function renderReadableText(parent, text) {
  const sentences = new Map();
  const words = [];
  for (const match of text.matchAll(READING_WORD)) {
    const range = sentenceRangeAt(text, match.index);
    const key = `${range.start}:${range.end}`;
    if (!sentences.has(key)) {
      const element = document.createElement("span");
      element.className = "reading-sentence";
      sentences.set(key, { ...range, element, words: [] });
    }
    const sentence = sentences.get(key);
    const element = document.createElement("span");
    element.textContent = match[0];
    element.dataset.word = "";
    const word = {
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
      element,
      sentenceElement: sentence.element,
    };
    sentence.words.push(word);
    words.push(word);
  }

  // Assemble in order, keeping the spaces and punctuation between words.
  let cursor = 0;
  for (const sentence of [...sentences.values()].sort((left, right) => left.start - right.start)) {
    if (sentence.start > cursor) parent.append(text.slice(cursor, sentence.start));
    let inner = sentence.start;
    for (const word of sentence.words) {
      if (word.start > inner) sentence.element.append(text.slice(inner, word.start));
      sentence.element.append(word.element);
      inner = word.end;
    }
    if (inner < sentence.end) sentence.element.append(text.slice(inner, sentence.end));
    parent.append(sentence.element);
    cursor = sentence.end;
  }
  if (cursor < text.length) parent.append(text.slice(cursor));
  return words;
}

function renderTextReadingPreview(text) {
  textReadingPreview.style.height = `${recognizedText.offsetHeight}px`;
  textReadingPreview.replaceChildren();
  textReadingPreview.scrollTop = 0;
  textPreviewWords = renderReadableText(textReadingPreview, text);
  // After an online read, the words to check get their dotted line here, in place,
  // as long as the text was not edited since.
  if (pageMarks && pageMarks.text === text) {
    for (const word of textPreviewWords) {
      if (pageMarks.unsure.some(([from, to]) => word.start < to && word.end > from)) word.element.classList.add("unsure-word");
    }
  }
  recognizedText.hidden = true;
  textReadingPreview.hidden = false;
  attachRuler();
}

// True when the element fills at least half of the window, or half of itself
// is in it (a short element), i.e. the reader is looking at it.
function mostlyOnScreen(element) {
  const box = element.getBoundingClientRect();
  const shown = Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0);
  return box.height > 0 && shown >= Math.min(box.height, window.innerHeight) / 2;
}

// Scrolls only `container` (never the page) so that `element` inside it shows.
function scrollWithin(container, element) {
  const outer = container.getBoundingClientRect();
  const inner = element.getBoundingClientRect();
  let by = 0;
  if (inner.top < outer.top) by = inner.top - outer.top - 8;
  else if (inner.bottom > outer.bottom) by = inner.bottom - outer.bottom + 8;
  if (by) {
    container.scrollBy({ top: by, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
}

function updateTextReadingBoundary(charIndex) {
  const word = textPreviewWords.find((item) => charIndex >= item.start && charIndex < item.end)
    ?? textPreviewWords.find((item) => item.start >= charIndex);
  if (!word || word === activeTextPreviewWord) return;
  if (activeTextPreviewWord) {
    activeTextPreviewWord.element.classList.remove("reading-word");
    activeTextPreviewWord.sentenceElement.classList.remove("reading-sentence-active");
  }
  activeTextPreviewWord = word;
  word.element.classList.add("reading-word");
  word.sentenceElement.classList.add("reading-sentence-active");
  resumeFollowingAt(word.element, textReadingPreview);
  if (!followWithRuler(word) && followReading) {
    scrollWithin(textReadingPreview, word.element);
  }
}

// Read-aloud keeps the word being read in view until the reader scrolls by
// themselves; then the screen stays where they put it (the highlight and ruler
// still move). Back at the word being read and still for a moment, or reading
// again, it follows again.
let followReading = true;
let lastHandScroll = 0;
const RESUME_AFTER_MS = 2000;
const stopFollowing = () => {
  if (!activeSpeechMode) return;
  followReading = false;
  lastHandScroll = Date.now();
};
// Dragging a slider or pressing keys in a list is not scrolling.
const onControl = (event) => Boolean(event.target?.closest?.("input, select, textarea, button"));
window.addEventListener("wheel", stopFollowing, { passive: true });
window.addEventListener("touchmove", (event) => {
  if (!onControl(event)) stopFollowing();
}, { passive: true });
window.addEventListener("keydown", (event) => {
  const scrollKey = ["PageUp", "PageDown", "Home", "End", " ", "ArrowUp", "ArrowDown"].includes(event.key);
  // On the scanned page the arrow keys move the ruler, not the screen.
  if (scrollKey && !onControl(event) && !event.target?.closest?.("#textReadingPreview")) stopFollowing();
});

// Follows again once the word being read is in view (in `area`, if given) and
// the reader has stopped scrolling.
function resumeFollowingAt(element, area = null) {
  if (followReading || Date.now() - lastHandScroll < RESUME_AFTER_MS) return;
  const box = element.getBoundingClientRect();
  const view = area ? area.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  if (box.top >= Math.max(0, view.top) && box.bottom <= Math.min(window.innerHeight, view.bottom)) {
    followReading = true;
  }
}

function clearTextHighlights() {
  if (activeTextPreviewWord) {
    activeTextPreviewWord.element.classList.remove("reading-word");
    activeTextPreviewWord.sentenceElement.classList.remove("reading-sentence-active");
  }
  activeTextPreviewWord = null;
}

function clearTextReadingPreview() {
  clearTextHighlights();
  textPreviewWords = [];
  rulerLines = [];
  rulerParts = null;
  rulerControls.hidden = true;
  delete textReadingPreview.dataset.ruler;
  textReadingPreview.replaceChildren();
  textReadingPreview.style.height = "";
  textReadingPreview.hidden = true;
  recognizedText.hidden = false;
}

// Reading ruler: keeps the reader's place one line (or a few) at a time on a
// scanned page. It follows read-aloud, and can be moved by tapping a line, the
// Previous/Next line buttons, or the arrow keys.
function rulerSize() {
  return Number(rulerLinesInput.value) || 0;
}

function attachRuler() {
  const part = (className) => {
    const element = document.createElement("div");
    element.className = className;
    element.setAttribute("aria-hidden", "true");
    return element;
  };
  rulerParts = { band: part("ruler-band"), above: part("ruler-mask"), below: part("ruler-mask") };
  textReadingPreview.append(rulerParts.above, rulerParts.below, rulerParts.band);
  textReadingPreview.dataset.away = rulerAwayInput.value;
  rulerIndex = 0;
  measureRulerLines();
  drawRuler();
}

function measureRulerLines() {
  rulerLines = [];
  for (const word of textPreviewWords) {
    const top = word.element.offsetTop;
    const bottom = top + word.element.offsetHeight;
    const line = rulerLines[rulerLines.length - 1];
    if (line && Math.abs(line.top - top) < 6) {
      line.bottom = Math.max(line.bottom, bottom);
      line.words.push(word);
    } else {
      rulerLines.push({ top, bottom, words: [word] });
    }
  }
}

// scroll: also bring the ruler into view (not when the reader scrolled away while it reads).
function drawRuler(scroll = true) {
  const size = rulerSize();
  const showing = Boolean(rulerParts) && size > 0 && rulerLines.length > 0 && !textReadingPreview.hidden;
  if (showing) textReadingPreview.dataset.ruler = "";
  else delete textReadingPreview.dataset.ruler;
  rulerControls.hidden = !(showing && rulerView);
  if (!showing) return;

  rulerIndex = Math.max(0, Math.min(rulerIndex, rulerLines.length - 1));
  const first = rulerLines[rulerIndex];
  const last = rulerLines[Math.min(rulerLines.length - 1, rulerIndex + size - 1)];
  const top = Math.max(0, first.top - 4);
  const bottom = last.bottom + 4;
  const { band, above, below } = rulerParts;
  band.style.top = `${top}px`;
  band.style.height = `${bottom - top}px`;
  above.style.top = "0px";
  above.style.height = `${top}px`;
  below.style.height = "0px"; // measure the page without the old mask
  below.style.top = `${bottom}px`;
  below.style.height = `${Math.max(0, textReadingPreview.scrollHeight - bottom)}px`;
  rulerPrevButton.disabled = rulerIndex === 0;
  rulerNextButton.disabled = rulerIndex + size >= rulerLines.length;

  const view = textReadingPreview;
  if (scroll && (top < view.scrollTop || bottom > view.scrollTop + view.clientHeight)) {
    view.scrollTo({
      top: Math.max(0, top - view.clientHeight / 3),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }
}

function moveRuler(index, scroll = true) {
  rulerIndex = index;
  drawRuler(scroll);
}

// Moves the ruler to the spoken word's line. Returns false if the ruler is off.
function followWithRuler(word) {
  if (!rulerParts || rulerSize() === 0 || !rulerLines.length) return false;
  const index = rulerLines.findIndex((line) => line.words.includes(word));
  if (index >= 0 && (index < rulerIndex || index >= rulerIndex + rulerSize())) moveRuler(index, followReading);
  return true;
}

function refreshRuler() {
  if (textReadingPreview.hidden || !textPreviewWords.length) return;
  measureRulerLines();
  drawRuler(!activeSpeechMode || followReading);
}

function setRulerView(on) {
  rulerView = on;
  rulerViewButton.setAttribute("aria-pressed", String(on));
  rulerViewButton.textContent = on ? "Edit text" : "Ruler view";
  if (on) {
    if (activeSpeechMode !== "text") renderTextReadingPreview(recognizedText.value);
    drawRuler();
    if (rulerSize() === 0) {
      setTextScanStatus("The reading ruler is off. Turn it on in Reading preferences.", "info");
    }
  } else if (activeSpeechMode === "text") {
    stopReading();
  } else {
    clearTextReadingPreview();
  }
  updateTextScanControls();
}

// Shows the result in blocks: what it is, then what the label suggests. Read
// aloud speaks the blocks in order, each with a short lead-in, and highlights the words.
// unsure: the name is only a low-confidence guess, so say "might be", not "is".
// With a label reading ("Read the label"), the label's words are the result:
// main words, then the important facts, then anything that could not be read.
function renderResult(result) {
  const { label, explanation, product, unsure, reading } = result;
  const blocks = reading
    ? [
      reading.main.length && { lead: "The label says: ", body: reading.main.join("\n"), className: "label-main" },
      expiredNote(reading.facts.find(([name]) => name === "Dates")?.[1]) && {
        heading: "Expired",
        lead: "Warning: ",
        body: expiredNote(reading.facts.find(([name]) => name === "Dates")?.[1]),
        className: "expired",
      },
      reading.facts.length && {
        heading: "Important",
        body: reading.facts.map(([name, value]) => `${name}: ${value}`).join("\n"),
        className: "fact-lines",
      },
      reading.nutrition && { heading: splitMarks(reading.nutrition.title).text || "Nutrition", nutrition: reading.nutrition },
      reading.unclear && { heading: "Check this yourself", lead: "Check this yourself: ", body: reading.unclear, className: "check-it" },
      photoTip(reading) && { heading: "Better photo", lead: "Tip: ", body: photoTip(reading), className: "photo-tip" },
    ].filter(Boolean)
    : [
      { body: describeObject(label, explanation, unsure) },
      product && { heading: "The label suggests", lead: "The label suggests this is ", body: product },
    ].filter(Boolean);

  activeWord = null;
  resultContent.replaceChildren();
  const title = document.createElement("h3");
  title.className = "object-title";
  title.tabIndex = -1; // so focus can move here and screen readers announce the result
  title.textContent = reading ? reading.item || label : label;
  if (reading) title.classList.add("item-kind");
  if (unsure) {
    const question = document.createElement("span");
    question.setAttribute("aria-hidden", "true");
    question.textContent = "?";
    const maybe = document.createElement("span");
    maybe.className = "visually-hidden";
    maybe.textContent = ", maybe";
    title.append(question, maybe);
  }
  resultContent.append(title);

  currentDescription = "";
  wordElements = [];
  // Puts text in `element` as tappable words and adds it to what Read aloud says.
  // end: the mark that ends this piece in speech (a full stop pauses between blocks).
  const addReadable = (element, marked, lead = "", end = ".") => {
    const { text, unsure } = splitMarks(marked);
    if (currentDescription) currentDescription += " ";
    const offset = currentDescription.length + lead.length;
    for (const word of renderReadableText(element, text)) {
      if (unsure.some(([from, to]) => word.start < to && word.end > from)) word.element.classList.add("unsure-word");
      wordElements.push({ ...word, start: word.start + offset, end: word.end + offset });
    }
    currentDescription += `${lead}${text}${/[.!?。！？:,]$/.test(text) ? "" : end}`;
  };
  for (const block of blocks) {
    const section = document.createElement("div");
    section.className = "result-block";
    if (block.heading) {
      const heading = document.createElement("h4");
      heading.className = "result-block-heading";
      heading.textContent = block.heading;
      section.append(heading);
    }
    if (block.nutrition) {
      renderNutrition(section, block.nutrition, addReadable);
    } else {
      const paragraph = document.createElement("p");
      paragraph.className = block.className ? `object-description ${block.className}` : "object-description";
      addReadable(paragraph, block.body, block.lead);
      section.append(paragraph);
    }
    resultContent.append(section);
  }
  // The rest of the label is folded away and not read aloud, so the result stays short.
  const otherWords = renderLabelOther(reading);
  if (otherWords) resultContent.append(otherWords);
  readButton.disabled = !("speechSynthesis" in window);
}

// "All other words on the label", folded away and not read aloud. They come in
// a second part that can take longer: until then the section says so.
function renderLabelOther(reading) {
  const other = reading?.other || [];
  const unchecked = reading?.uncheckedLines || [];
  if (!reading || (!other.length && !unchecked.length && !reading.wordsPending && !reading.wordsNote)) return null;
  const rest = document.createElement("details");
  rest.className = "result-block label-other";
  const summary = document.createElement("summary");
  summary.textContent = reading.wordsPending ? "All other words on the label: still reading…" : "All other words on the label";
  rest.append(summary);
  if (other.length) {
    const text = document.createElement("p");
    for (const [index, line] of other.entries()) {
      if (index) text.append("\n");
      appendMarked(text, line);
    }
    rest.append(text);
  }
  // Lines only one read saw (often small print): shown apart, all dotted.
  if (unchecked.length) {
    const heading = document.createElement("h4");
    heading.className = "result-block-heading";
    heading.textContent = "Not double-checked: check these yourself";
    const text = document.createElement("p");
    for (const [index, line] of unchecked.entries()) {
      if (index) text.append("\n");
      appendMarked(text, `⟦${line}⟧`);
    }
    rest.append(heading, text);
  }
  if (reading.wordsNote) {
    const note = document.createElement("p");
    note.className = "label-other-note";
    note.textContent = reading.wordsNote;
    rest.append(note);
  }
  return rest;
}

// Words the second read did not read the same way come wrapped in ⟦ ⟧. Returns
// the text without the marks and the [from, to) ranges that were marked.
function splitMarks(marked) {
  const unsure = [];
  let text = "";
  for (const piece of String(marked || "").split(/(⟦[^⟧]*⟧)/)) {
    if (piece.startsWith("⟦") && piece.endsWith("⟧")) {
      unsure.push([text.length, text.length + piece.length - 2]);
      text += piece.slice(1, -1);
    } else {
      text += piece.replace(/[⟦⟧]/g, "");
    }
  }
  return { text, unsure };
}

// Plain (not read-aloud) text with the unsure words given a dotted line.
function appendMarked(parent, marked) {
  const { text, unsure } = splitMarks(marked);
  let cursor = 0;
  for (const [from, to] of unsure) {
    parent.append(text.slice(cursor, from));
    const word = document.createElement("span");
    word.className = "unsure-word";
    word.textContent = text.slice(from, to);
    parent.append(word);
    cursor = to;
  }
  parent.append(text.slice(cursor));
}

// The nutrition table as a table: serving lines, then one row per nutrient,
// read aloud as "熱量: 152大卡, 507大卡." A "?" is a number that could not be
// read for sure.
function renderNutrition(section, table, addReadable) {
  for (const line of table.serving) {
    const paragraph = document.createElement("p");
    paragraph.className = "object-description nutrition-serving";
    addReadable(paragraph, line);
    section.append(paragraph);
  }
  const values = Math.max(...table.rows.map((row) => row.length - 1));
  // The column headings may or may not include one for the names.
  const headings = table.columns.length === values ? ["", ...table.columns]
    : table.columns.length === values + 1 ? table.columns : null;
  const grid = document.createElement("table");
  grid.className = "nutrition-table";
  if (headings) {
    const head = grid.createTHead().insertRow();
    for (const text of headings) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = text;
      head.append(cell);
    }
  }
  const body = grid.createTBody();
  for (const row of table.rows) {
    const line = body.insertRow();
    const name = document.createElement("th");
    name.scope = "row";
    line.append(name);
    const cells = row.slice(1);
    // Empty cells are shown but not said ("Calories: 190." not "190, .").
    const lastFilled = cells.findLastIndex(Boolean);
    addReadable(name, row[0], "", lastFilled >= 0 ? ":" : ".");
    cells.forEach((value, index) => {
      const cell = line.insertCell();
      if (!value) return;
      const end = index < lastFilled ? "," : ".";
      // Said with its column ("每份 152大卡, 每100公克 507大卡"), so a listener knows
      // which number is which; the table on screen shows the headings once.
      const column = headings?.[index + 1] ? `${headings[index + 1]} ` : "";
      if (value === "?") {
        // Shown as "?", said as "not sure".
        cell.textContent = "?";
        cell.className = "unsure-value";
        cell.title = "Not sure: check it yourself";
        currentDescription += ` ${column}not sure${end}`;
      } else {
        addReadable(cell, value, column, end);
      }
    });
  }
  section.append(grid);
}

// Recent scans of this visit: tap one to see and hear it again.
function rememberScan(result) {
  recentScans.unshift({ result, time: new Date() });
  recentScans.length = Math.min(recentScans.length, RECENT_SCANS_KEPT);
  historyList.replaceChildren(...recentScans.map((scan) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("span");
    name.textContent = scan.result.label;
    const time = document.createElement("time");
    time.dateTime = scan.time.toISOString();
    time.textContent = scan.time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    button.append(name, time);
    button.addEventListener("click", () => {
      stopReading();
      renderResult(scan.result);
      retryButton.hidden = true;
      labelButton.hidden = true;
      sideButton.hidden = true;
      setStatus(`Showing an earlier scan: ${scan.result.label}.`, "info");
      resultContent.querySelector(".object-title")?.focus();
    });
    item.append(button);
    return item;
  }));
  historyCard.hidden = false;
}

// Says one tapped word, in a voice that speaks its language, and marks it while speaking.
function speakWord(word) {
  if (!("speechSynthesis" in window)) return;
  stopReading();
  window.speechSynthesis.cancel();
  const chinese = /\p{Script=Han}/u.test(word.text);
  const utterance = new SpeechSynthesisUtterance(word.text);
  utterance.rate = Number(speechRateInput.value);
  const chosenVoice = voiceChoice.value === "" ? null : speechVoices[Number(voiceChoice.value)];
  const voice = voiceForRun({ chinese }, chosenVoice);
  if (voice) utterance.voice = voice;
  if (chinese) utterance.lang = voice?.lang || "zh-TW";
  const unmark = () => word.element.classList.remove("tapped-word");
  word.element.classList.add("tapped-word");
  utterance.onend = unmark;
  utterance.onerror = unmark;
  window.speechSynthesis.speak(utterance);
}

function updateSpeechBoundary(charIndex) {
  const word = wordElements.find((item) => charIndex >= item.start && charIndex < item.end)
    ?? wordElements.find((item) => item.start >= charIndex);
  if (!word || word === activeWord) return;
  if (activeWord) {
    activeWord.element.classList.remove("reading-word");
    activeWord.sentenceElement.classList.remove("reading-sentence-active");
  }
  activeWord = word;
  word.element.classList.add("reading-word");
  word.sentenceElement.classList.add("reading-sentence-active");
  // Follow the voice only while the reader is looking at the result: scrolled
  // away (to Reading preferences, say), the page stays where they put it.
  resumeFollowingAt(word.element);
  if (followReading && mostlyOnScreen(resultContent)) {
    word.element.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

function findChineseVoice() {
  return speechVoices.find((voice) => /^zh[-_](TW|Hant)/i.test(voice.lang))
    || speechVoices.find((voice) => /^zh[-_]HK/i.test(voice.lang))
    || speechVoices.find((voice) => /^zh/i.test(voice.lang))
    || null;
}

// Reading preferences are remembered on this device. Storage can be blocked
// (private browsing), so every access is optional.
function loadSetting(name) {
  try {
    return localStorage.getItem(`clearview-${name}`);
  } catch {
    return null;
  }
}

function saveSetting(name, value) {
  try {
    localStorage.setItem(`clearview-${name}`, value);
  } catch {
    // Not saved; the setting still applies for this visit.
  }
}

function refreshVoices() {
  if (!("speechSynthesis" in window)) return;
  // The chosen voice's name, read from the old list before it is replaced.
  const previousName = voiceChoice.value === ""
    ? loadSetting("voice")
    : speechVoices[Number(voiceChoice.value)]?.name;
  speechVoices = window.speechSynthesis.getVoices();
  voiceChoice.replaceChildren(new Option("Default voice", ""));
  for (const [index, voice] of speechVoices.entries()) {
    const option = new Option(voice.name, String(index));
    voiceChoice.add(option);
  }
  const previousIndex = speechVoices.findIndex((voice) => voice.name === previousName);
  if (previousIndex >= 0) {
    voiceChoice.value = String(previousIndex);
  }
}

function readAloud() {
  if (!currentDescription || !("speechSynthesis" in window)) {
    setStatus("Text-to-speech is not available in this browser.", "error");
    return;
  }
  window.speechSynthesis.cancel();
  const requestId = ++speechRequestId;
  activeSpeechMode = "description";
  followReading = true;
  const selectedVoice = voiceChoice.value === ""
    ? null
    : speechVoices[Number(voiceChoice.value)];
  startSpeechUtterance({
    mode: "description",
    text: currentDescription,
    sourceStart: 0,
    offset: 0,
    voice: selectedVoice,
  }, 0, requestId);
  readButton.disabled = true;
  stopButton.disabled = false;
  if (scanStatus.dataset.kind !== "warning") setStatus("Reading the result aloud…", "success");
  watchSpeechStart(activeSpeechState, requestId);
}

// A browser that blocks speech gives no start, end or error: after a while, give
// the Read button back instead of leaving it greyed out.
const SPEECH_START_WAIT_MS = 5000;
function watchSpeechStart(state, requestId) {
  setTimeout(() => {
    if (!state || state.started || requestId !== speechRequestId) return;
    stopReading();
    if (state.mode === "text") setTextScanStatus("Tap Read all aloud to hear the text.", "info");
    else setStatus("Tap Read aloud to hear the result.", "info");
  }, SPEECH_START_WAIT_MS);
}

// iPhones only let a page speak once speech has started during a tap. Auto
// read-aloud starts when the cloud answers, seconds after the tap, so it was
// silently blocked. A silent word on the first tap allows speech for the visit.
let speechUnlocked = false;
document.addEventListener("click", () => {
  if (speechUnlocked || !("speechSynthesis" in window)) return;
  speechUnlocked = true;
  const silent = new SpeechSynthesisUtterance(" ");
  silent.volume = 0;
  window.speechSynthesis.speak(silent);
}, true);

// Splits text (from `from` on) into runs of Chinese and non-Chinese writing, so
// each run can be read by a voice that speaks its language: an English voice
// silently skips Chinese characters, even mid-sentence ("The label reads: 烏龍茶").
// Pieces with no Latin letters (digits, punctuation, spaces) stay with the run
// before them, so "500 毫升" or "。" don't get a voice of their own.
const CHINESE_RUN = /[\p{Script=Han}　-〿＀-￯]+/gu;

function splitByLanguage(text, from = 0) {
  const pieces = [];
  let cursor = from;
  for (const match of text.slice(from).matchAll(CHINESE_RUN)) {
    const start = from + match.index;
    if (start > cursor) pieces.push({ start: cursor, end: start, chinese: false });
    pieces.push({ start, end: start + match[0].length, chinese: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) pieces.push({ start: cursor, end: text.length, chinese: false });

  const runs = [];
  for (const piece of pieces) {
    const run = runs[runs.length - 1];
    const hasLatin = /[a-z]/i.test(text.slice(piece.start, piece.end));
    if (run && (run.chinese === piece.chinese || (!piece.chinese && !hasLatin))) {
      run.end = piece.end;
    } else {
      runs.push({ ...piece });
    }
  }
  return runs;
}

// Cuts a long run into sentence-sized pieces, each read as its own utterance.
// Online voices (Chrome's Google voices, used here for Chinese) report no word
// positions, so the highlight can only move when a new piece starts; and Chrome
// cuts those voices off after about 15 seconds of one utterance. Each piece is at
// most about 11-13 seconds at the slowest speech speed.
const SPEECH_PIECE_CHARS = { latin: 120, chinese: 40 };
const SPEECH_PIECE_END = /[.!?;。！？；\n]+\s*/gu;

function splitIntoSpeechPieces(text, run) {
  const limit = run.chinese ? SPEECH_PIECE_CHARS.chinese : SPEECH_PIECE_CHARS.latin;
  const pieces = [];
  let start = run.start;
  while (start < run.end) {
    let end = Math.min(run.end, start + limit);
    if (end < run.end) {
      // Cut after the last sentence end that fits, else at the last space, else hard.
      const part = text.slice(start, end);
      let cut = 0;
      for (const match of part.matchAll(SPEECH_PIECE_END)) cut = match.index + match[0].length;
      if (!cut) cut = part.lastIndexOf(" ") + 1;
      if (cut > 0) end = start + cut;
    }
    if (text.slice(start, end).trim()) pieces.push({ start, end, chinese: run.chinese });
    start = end;
  }
  return pieces;
}

// The reader's chosen voice is used unless it can't speak the run's language.
function voiceForRun(run, chosenVoice) {
  const chosenSpeaksChinese = /^zh/i.test(chosenVoice?.lang || "");
  if (run.chinese && !chosenSpeaksChinese) return findChineseVoice();
  return chosenVoice;
}

function reportSpeechBoundary(state, charIndex, charLength) {
  state.offset = Math.min(state.text.length, charIndex);
  if (state.mode === "description") {
    updateSpeechBoundary(charIndex);
    return;
  }
  const boundaryLength = Number.isFinite(charLength) && charLength > 0
    ? charLength
    : splitIntoWords(state.text).find((word) => word.start <= charIndex && charIndex < word.end)?.end - charIndex || 1;
  recognizedText.setSelectionRange(
    state.sourceStart + charIndex,
    Math.min(state.sourceStart + state.text.length, state.sourceStart + charIndex + boundaryLength),
  );
  updateTextReadingBoundary(state.sourceStart + charIndex);
}

function endTextReading() {
  // Drop the last highlighted word, so the button doesn't switch to "Read selected words".
  recognizedText.setSelectionRange(recognizedText.selectionEnd, recognizedText.selectionEnd);
  if (rulerView) clearTextHighlights();
  else clearTextReadingPreview();
  updateTextScanControls();
}

function finishSpeech(state) {
  activeSpeechMode = null;
  activeSpeechState = null;
  if (state.mode === "description") {
    if (activeWord) {
      activeWord.element.classList.remove("reading-word");
      activeWord.sentenceElement.classList.remove("reading-sentence-active");
      activeWord = null;
    }
    readButton.disabled = false;
    stopButton.disabled = true;
    setStatus("Finished reading. You can listen again at any time.", "success");
  } else {
    endTextReading();
    setTextScanStatus("Finished reading the selected text.", "success");
  }
}

function failSpeech(state) {
  activeSpeechMode = null;
  activeSpeechState = null;
  if (state.mode === "description") {
    readButton.disabled = false;
    stopButton.disabled = true;
    setStatus("The browser could not read this explanation aloud.", "error");
  } else {
    endTextReading();
    setTextScanStatus("The browser could not read this text aloud.", "error");
  }
}

function startSpeechUtterance(state, offset, requestId) {
  if (!state.text.slice(offset).trim()) return;
  state.offset = offset;
  activeSpeechState = state;
  const isCurrent = () => requestId === speechRequestId && activeSpeechMode === state.mode;
  const runs = splitByLanguage(state.text, offset).flatMap((run) => splitIntoSpeechPieces(state.text, run));
  let chineseWithoutVoice = false;

  // One utterance per sentence-sized piece of each language run; the browser plays them in order.
  runs.forEach((run, index) => {
    const utterance = new SpeechSynthesisUtterance(state.text.slice(run.start, run.end));
    utterance.rate = Number(speechRateInput.value);
    const voice = voiceForRun(run, state.voice);
    if (voice) utterance.voice = voice;
    if (run.chinese) {
      utterance.lang = voice?.lang || "zh-TW";
      if (!/^zh/i.test(voice?.lang || "")) chineseWithoutVoice = true;
    }
    // Some voices (such as Google's online ones) never report word boundaries,
    // so highlighting also moves at the start of every run.
    utterance.onstart = () => {
      state.started = true;
      if (isCurrent()) reportSpeechBoundary(state, run.start);
    };
    utterance.onboundary = (event) => {
      if (isCurrent()) {
        reportSpeechBoundary(state, run.start + Math.max(0, event.charIndex || 0), event.charLength);
      }
    };
    if (index === runs.length - 1) {
      utterance.onend = () => {
        if (isCurrent()) finishSpeech(state);
      };
    }
    utterance.onerror = (event) => {
      if (!isCurrent() || event.error === "canceled" || event.error === "interrupted") return;
      window.speechSynthesis.cancel();
      failSpeech(state);
    };
    window.speechSynthesis.speak(utterance);
  });

  if (chineseWithoutVoice) {
    const message = "This device has no Chinese voice, so Chinese text may be skipped. "
      + "Add a Chinese (Taiwan) voice in your device's text-to-speech settings.";
    if (state.mode === "text") setTextScanStatus(message, "warning");
    else setStatus(message, "warning");
  }
}

function updateReadingSpeechRate() {
  const output = document.querySelector("#speechRateValue");
  output.value = `${Number(speechRateInput.value).toFixed(1)}×`;
  continueWithNewSettings("Speech speed updated; continuing from the current word.");
}

// A new speed or voice takes effect at once: reading goes on from the current word.
function continueWithNewSettings(message) {
  if (!activeSpeechState || !("speechSynthesis" in window)) return;

  const state = {
    ...activeSpeechState,
    voice: voiceChoice.value === "" ? null : speechVoices[Number(voiceChoice.value)],
    started: false,
  };
  const offset = state.offset;
  if (offset >= state.text.length) return;
  const requestId = ++speechRequestId;
  window.speechSynthesis.cancel();
  activeSpeechMode = state.mode;
  // Said first, so a "no Chinese voice" warning from the restart is not hidden.
  if (state.mode === "text") setTextScanStatus(message, "success");
  else setStatus(message, "success");
  startSpeechUtterance(state, offset, requestId);
  watchSpeechStart(state, requestId);
}

function stopReading() {
  const stoppedMode = activeSpeechMode;
  speechRequestId += 1;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (activeWord) {
    activeWord.element.classList.remove("reading-word");
    activeWord.sentenceElement.classList.remove("reading-sentence-active");
    activeWord = null;
  }
  // Cleared first so the scanner's Read button stops saying "Stop".
  activeSpeechMode = null;
  activeSpeechState = null;
  if (stoppedMode === "text") {
    endTextReading();
    setTextScanStatus("Reading stopped.", "info");
  } else if (stoppedMode === "description") {
    readButton.disabled = false;
    stopButton.disabled = true;
  }
}

function updateOcrProgress(message) {
  if (!textScanInProgress || !message?.status) return;
  const percent = Number.isFinite(message.progress)
    ? ` ${Math.round(message.progress * 100)}%`
    : "";
  setTextScanStatus(`${message.status}${percent}…`);
}

function selectedOcrLanguage() {
  const value = document.querySelector('input[name="ocrLanguage"]:checked')?.value;
  return OCR_LANGUAGES[value] ? value : "chi_tra";
}

async function getTextOcrWorker(language = selectedOcrLanguage()) {
  if (!window.Tesseract?.createWorker) {
    throw new Error(
      "The on-device text reader could not load. Check your internet connection and reload the page.",
    );
  }
  if (textOcrWorkerPromise && textOcrWorkerLanguage !== language) {
    // Another language was chosen: free the old reader's memory before loading the new one.
    const oldWorker = textOcrWorkerPromise;
    textOcrWorkerPromise = null;
    oldWorker.then((worker) => worker.terminate()).catch(() => {});
  }
  if (!textOcrWorkerPromise) {
    textOcrWorkerLanguage = language;
    textOcrWorkerPromise = window.Tesseract.createWorker(
      OCR_LANGUAGES[language].codes,
      1,
      {
        workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
        corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2",
        langPath: "https://tessdata.projectnaptha.com/4.0.0",
        gzip: true,
        logger: updateOcrProgress,
      },
      {
        tessedit_pageseg_mode: window.Tesseract.PSM.AUTO,
        preserve_interword_spaces: "1",
      },
    ).catch((error) => {
      textOcrWorkerPromise = null;
      throw error;
    });
  }
  return textOcrWorkerPromise;
}

async function prepareOcrImage(blob) {
  const image = await loadImage(blob);
  const maxSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = Math.min(1.6, 2000 / maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("This browser could not prepare the image for text recognition.");
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.filter = "grayscale(1)";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  evenOutLighting(context, image, canvas.width, canvas.height);
  return canvas;
}

// Divides each pixel by the page's local background brightness, so shadows (a
// book's fold) and coloured backgrounds (text printed on a picture) turn white
// and only the text stays dark. On a test photo of an open picture book this
// took text accuracy from 63% to 97%; flat pages were unchanged.
function evenOutLighting(context, image, width, height) {
  const pixels = context.getImageData(0, 0, width, height);
  // Background estimate: shrink the photo, keep each spot's brightest neighbour
  // (which wipes out thin dark text), then blur it back up to full size.
  const smallWidth = Math.max(1, Math.round(width / 16));
  const smallHeight = Math.max(1, Math.round(height / 16));
  const small = document.createElement("canvas");
  small.width = smallWidth;
  small.height = smallHeight;
  const smallContext = small.getContext("2d", { willReadFrequently: true });
  smallContext.filter = "grayscale(1)";
  smallContext.drawImage(image, 0, 0, smallWidth, smallHeight);
  const smallPixels = smallContext.getImageData(0, 0, smallWidth, smallHeight);
  for (let pass = 0; pass < 2; pass += 1) {
    const source = new Uint8ClampedArray(smallPixels.data);
    for (let y = 0; y < smallHeight; y += 1) {
      for (let x = 0; x < smallWidth; x += 1) {
        let brightest = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = Math.min(smallWidth - 1, Math.max(0, x + dx));
            const ny = Math.min(smallHeight - 1, Math.max(0, y + dy));
            brightest = Math.max(brightest, source[(ny * smallWidth + nx) * 4]);
          }
        }
        const index = (y * smallWidth + x) * 4;
        smallPixels.data[index] = smallPixels.data[index + 1] = smallPixels.data[index + 2] = brightest;
      }
    }
  }
  smallContext.putImageData(smallPixels, 0, 0);
  const background = document.createElement("canvas");
  background.width = width;
  background.height = height;
  const backgroundContext = background.getContext("2d", { willReadFrequently: true });
  backgroundContext.filter = "blur(8px)";
  backgroundContext.imageSmoothingQuality = "high";
  backgroundContext.drawImage(small, 0, 0, width, height);
  const backgroundLight = backgroundContext.getImageData(0, 0, width, height).data;

  // Text is well under 55% of its background's brightness; paper is near 100%.
  const data = pixels.data;
  for (let index = 0; index < data.length; index += 4) {
    const ratio = data[index] / Math.max(1, backgroundLight[index]);
    const value = Math.max(0, Math.min(255, ((ratio - 0.55) / 0.35) * 255));
    data[index] = data[index + 1] = data[index + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
}

async function scanTextImage() {
  if (textScanInProgress) return;
  if (!textSelectedImage) {
    setTextScanStatus("Start the camera and capture a page, or choose a photo first.", "warning");
    return;
  }
  textScanInProgress = true;
  scanTextButton.disabled = true;
  updateTextScanControls();
  try {
    stopReading();
    if (rulerView) setRulerView(false);
    textUnsure.hidden = true;
    pageMarks = null;
    if (pageReaderMode() === "online" && navigator.onLine) {
      try {
        await readPageOnline(textSelectedImage);
        return;
      } catch (error) {
        console.error("Online page reading failed; reading on this phone", error);
        setTextScanStatus(`${error.message || "Couldn't read online."} Reading on this phone instead…`, "warning");
      }
    }
    const language = selectedOcrLanguage();
    setTextScanStatus(`Getting the ${OCR_LANGUAGES[language].name} reader ready…`);
    const worker = await getTextOcrWorker(language);
    setTextScanStatus("Enhancing the image and recognizing text…");
    const ocrImage = await prepareOcrImage(textSelectedImage);
    const { data } = await worker.recognize(ocrImage);
    const text = typeof data.text === "string" ? data.text.trim() : "";
    recognizedText.value = text;
    if (!text) {
      setTextScanStatus(
        "No text was found. Try a sharper, closer photo with the page upright and without glare.",
        "warning",
      );
    } else {
      setTextScanStatus(
        data.confidence < 55
          ? "Text read on this phone. Many words may be wrong, so check them."
          : "Text read on this phone. Some words may be wrong.",
        data.confidence < 55 ? "warning" : "success",
      );
    }
  } catch (error) {
    setTextScanStatus(
      error.message || "Text recognition failed. Check your connection and try again.",
      "error",
    );
  } finally {
    textScanInProgress = false;
    updateTextScanControls();
  }
}

// Read a page online: two separate reads; words they disagree on are listed under
// the text ("Check these words on the page"), since the text box can't mark them.
async function readPageOnline(image) {
  setTextScanStatus("Reading the page online. This takes about 10 seconds…");
  const photo = await shrinkPhoto(image, MAX_OCR_IMAGE_SIDE);
  let response;
  try {
    response = await fetch("/api/identify?page=1", {
      method: "POST",
      headers: { "Content-Type": photo.type || "image/jpeg", "X-ClearView-Client": "phone" },
      body: photo,
      signal: AbortSignal.timeout(LABEL_TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? "The page took too long to read online." : "Couldn't reach the internet.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.page) throw new Error(payload?.error || "Couldn't read the page online.");
  const { lines, unsure, note } = payload.page;
  const marked = splitMarks(lines.join("\n"));
  const lead = marked.text.length - marked.text.trimStart().length;
  const text = marked.text.trim();
  recognizedText.value = text;
  pageMarks = { text, unsure: marked.unsure.map(([from, to]) => [from - lead, to - lead]) };
  if (!text) {
    setTextScanStatus("No text was found. Try a sharper, closer photo with the page upright and without glare.", "warning");
    return;
  }
  if (unsure.length) {
    textUnsure.textContent = `Check these words on the page: ${unsure.join("、")}`;
    textUnsure.hidden = false;
  }
  setTextScanStatus(note || "Text read online and double-checked.", note ? "warning" : "success");
}

// The photo at most maxSide pixels on its longer side (a phone photo can be over the 4 MB limit).
async function shrinkPhoto(blob, maxSide) {
  const image = await loadImage(blob);
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  if (scale === 1 && blob.size < 3.5 * 1024 * 1024) return blob;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas, 0.9);
}

async function copyScannerText(selectedOnly) {
  const start = selectedOnly ? recognizedText.selectionStart : 0;
  const end = selectedOnly ? recognizedText.selectionEnd : recognizedText.value.length;
  const text = recognizedText.value.slice(start, end).trim();
  if (!text) {
    setTextScanStatus(
      selectedOnly ? "Select some recognized text first, or choose Copy all." : "There is no recognized text to copy.",
      "warning",
    );
    return;
  }
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error("Clipboard access is unavailable in this browser. Select the text and copy it manually.");
    }
    await navigator.clipboard.writeText(text);
    setTextScanStatus(selectedOnly ? "Selected text copied." : "All recognized text copied.", "success");
  } catch (error) {
    setTextScanStatus(error.message || "Could not copy the text.", "error");
  }
}

function readScannerText(selectedOnly) {
  if (!("speechSynthesis" in window)) {
    setTextScanStatus("Text-to-speech is not available in this browser.", "error");
    return;
  }
  // In ruler view, "Read all" starts at the ruler's line.
  const rulerStart = rulerView && rulerLines.length ? rulerLines[rulerIndex].words[0].start : 0;
  const selectionStart = selectedOnly ? recognizedText.selectionStart : rulerStart;
  const selectionEnd = selectedOnly ? recognizedText.selectionEnd : recognizedText.value.length;
  const source = recognizedText.value.slice(selectionStart, selectionEnd);
  const text = source.trim();
  if (!text) {
    setTextScanStatus(
      selectedOnly ? "Select a word or passage in the recognized text first." : "There is no recognized text to read.",
      "warning",
    );
    return;
  }
  const leadingSpace = source.length - source.trimStart().length;
  const sourceStart = selectionStart + leadingSpace;
  const selectedVoice = voiceChoice.value === ""
    ? null
    : speechVoices[Number(voiceChoice.value)];

  window.speechSynthesis.cancel();
  const requestId = ++speechRequestId;
  activeSpeechMode = "text";
  followReading = true;
  const speechState = {
    mode: "text",
    text,
    sourceStart,
    offset: 0,
    voice: selectedVoice,
  };
  if (!rulerView) renderTextReadingPreview(recognizedText.value);
  startSpeechUtterance(speechState, 0, requestId);
  updateTextScanControls();
  setTextScanStatus(selectedOnly ? "Reading selected text…" : "Reading all recognized text…", "success");
}

// Long enough for a slow phone connection; after this, give up instead of
// leaving the user waiting with no answer.
const CLOUD_TIMEOUT_MS = 20000;
// "Not right? Try again" asks a slower, smarter model, so it may wait longer.
const CAREFUL_TIMEOUT_MS = 60000;
// "Read the label" waits longest: the back of a Lindt bar or a shampoo bottle (3,000+
// characters in several languages) took 60-120 s in the 2026-12-04 Carrefour test.
const LABEL_TIMEOUT_MS = 150000;

// Sends the photo (or the closest object's crop) to the ClearView cloud.
// careful: use the slower, smarter model.
// label: "core" (main words, facts, table) or "text" (all other words) of Read the label.
async function askCloud(image, { careful = false, label = "" } = {}) {
  if (!navigator.onLine) throw new Error("You're offline. Connect to the internet and try again.");
  let response;
  try {
    response = await fetch(label ? `/api/identify?label=1&part=${label}` : careful ? "/api/identify?careful=1" : "/api/identify", {
      method: "POST",
      headers: {
        "Content-Type": image.type || "image/jpeg",
        "X-ClearView-Client": "phone",
      },
      body: image,
      signal: AbortSignal.timeout(label ? LABEL_TIMEOUT_MS : careful ? CAREFUL_TIMEOUT_MS : CLOUD_TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Cloud request failed", error);
    throw new Error(error.name === "TimeoutError"
      ? "The internet is too slow right now. Please try again."
      : "Couldn't reach the internet. Please try again.");
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error || "Could not identify that photo. Please try again.");
  }
  return payload || {};
}

function noObjectMessage(payload) {
  // The model's raw reply helps debugging but means nothing to users.
  console.warn("No object named by the cloud", payload);
  return "I couldn't tell what this is. Move closer, use more light, and try again.";
}

const trimmed = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

// Decides what to show and say. The cloud looks at the object closely, so its
// name wins; only when it gives none does the on-device detector's name stand
// in, and then we say how sure it is ("might be").
function buildResult(payload, detected) {
  const { closest } = detected;
  const unsure = Boolean(closest && !payload.label && closest.confidence < UNSURE_BELOW);
  const label = trimmed(payload.label, 80) || closest?.label || (payload.recognizedText ? "Labeled item" : "");
  if (!label) throw new Error(noObjectMessage(payload));

  const description = trimmed(payload.description, 360);
  const explanation = description && description.toLowerCase() !== label.toLowerCase()
    ? description
    : label === "Labeled item"
      ? `I could not tell what this is. Its label reads: ${trimmed(payload.recognizedText, 240)}.`
      : descriptions[label.toLowerCase()] || "It is an everyday object. Its exact purpose may depend on the item.";
  return {
    label,
    explanation,
    product: trimmed(payload.product, 120),
    unsure,
  };
}

function resultStatus(result, describedOnline) {
  if (result.unsure) {
    return ["Not sure about this one. Try another angle, move closer, or use more light.", "warning"];
  }
  if (!describedOnline) {
    return ["Named on your phone only. The full description didn't load.", "warning"];
  }
  return ["Found it.", "success"];
}

// again: "Not right? Try again". A slower, smarter model then looks at the whole
// photo (the first try usually saw only the closest object); the objects found before are reused.
async function scanImage({ again = false } = {}) {
  if (!selectedImage) {
    setStatus("Capture a photo or choose one before scanning.", "error");
    return;
  }
  const run = ++scanRun;
  const image = selectedImage;
  const outdated = () => run !== scanRun;
  stopReading();
  scanButton.disabled = true;
  retryButton.disabled = true;
  labelButton.disabled = true;
  scanButton.textContent = "Identifying…";
  setStatus(again
    ? "Looking more carefully. This can take up to a minute…"
    : "Finding objects in the photo…");
  try {
    // 1. Find every object on the phone.
    let detected = { closest: null, objects: [] };
    if (again && lastScan) {
      detected = lastScan.detected;
    } else {
      try {
        detected = await detectObjects(image);
      } catch (error) {
        console.error("On-device object detection failed; describing the whole photo", error);
      }
      if (outdated()) return;
    }

    // 2. Ask the cloud about the closest one; if that fails, use the on-device name.
    if (!again) setStatus("Describing the closest object…");
    const upload = detected.closest && !again ? await cropDetection(image, detected.closest) : image;
    let payload = {};
    let describedOnline = true;
    try {
      payload = await askCloud(upload, { careful: again });
    } catch (error) {
      if (!detected.closest || again) throw error;
      console.error("Online description failed; using the on-device name", error);
      describedOnline = false;
    }
    if (outdated()) return;

    // 3. Show it and say how sure we are.
    const result = buildResult(payload, detected);
    const sameAgain = again && lastScan?.label.toLowerCase() === result.label.toLowerCase();
    renderResult(result);
    rememberScan(result);
    lastScan = { detected, label: result.label, result };
    retryButton.hidden = false;
    labelButton.hidden = false;
    resultContent.parentElement.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "nearest",
    });
    if (sameAgain) {
      setStatus("Same answer again. Take a new photo from another angle, closer, or with more light.", "warning");
    } else {
      setStatus(...resultStatus(result, describedOnline));
    }
    // Screen readers stay on the scan button unless told; move them to the answer.
    resultContent.querySelector(".object-title")?.focus({ preventScroll: true });
    if (autoReadInput.checked) readAloud();
  } catch (error) {
    if (!outdated()) setStatus(error.message || "Could not identify that photo. Please try again.", "error");
  } finally {
    // An outdated scan leaves the buttons to the newer photo or scan.
    if (!outdated()) {
      scanButton.disabled = false;
      retryButton.disabled = false;
      labelButton.disabled = false;
      scanButton.textContent = "Identify object";
    }
  }
}

// "Read the label": a slower, stronger model reads every word on the label of
// the whole photo (the label may reach past the closest object's box) and sorts
// it. It uses more of the free daily allowance, so it runs only when asked.
async function readLabel() {
  if (!selectedImage || !lastScan) return;
  const run = scanRun;
  const outdated = () => run !== scanRun;
  stopReading();
  labelButton.disabled = true;
  scanButton.disabled = true;
  retryButton.disabled = true;
  setStatus("Reading the label. This takes about 10 seconds…");
  // A long label takes much longer: say so, so the wait doesn't look stuck.
  const longLabel = setTimeout(() => {
    if (!outdated()) setStatus("This label has a lot of text. Still reading… (up to 2 minutes)");
  }, 20000);
  try {
    // Both parts at once: the important part (short) comes first, all the other
    // words (long on a busy label) follow into the folded section.
    const image = labelImage || selectedImage;
    const wordsPart = askCloud(image, { label: "text" }).catch((error) => {
      console.error("Other words of the label failed", error);
      return null;
    });
    const core = await askCloud(image, { label: "core" });
    if (outdated()) return;
    const read = ++labelReads;
    let reading = core.reading && { ...core.reading, wordsPending: true, read };
    if (!reading) {
      // Nothing important was readable: the other words may still say something.
      const words = (await wordsPart)?.words;
      if (outdated()) return;
      if (words?.other.length) reading = { item: "", main: [], facts: [], unclear: words.note, ...words, read };
    }
    if (!reading) {
      setStatus("I couldn't read any words on this label. Move closer, avoid glare, and try again.", "warning");
      return;
    }
    const result = { ...lastScan.result, reading };
    renderResult(result);
    // Recent scans then show the label reading too.
    if (recentScans[0]?.result === lastScan.result) recentScans[0].result = result;
    lastScan.result = result;
    // A second read costs as much and says the same, unless the numbers could
    // not be double-checked in time: then trying again can help.
    labelButton.hidden = !reading.unchecked;
    sideButton.hidden = false;
    setStatus(reading.unclear ? "Read the label. Some of it couldn't be read: see below." : "Read the label.",
      reading.unclear ? "warning" : "success");
    resultContent.querySelector(".object-title")?.focus({ preventScroll: true });
    if (autoReadInput.checked) readAloud();
    if (reading.wordsPending) fillInOtherWords(result, wordsPart, outdated);
    if (needsDateSearch(reading)) searchSidewaysDate(image, read, outdated);
  } catch (error) {
    if (!outdated()) setStatus(error.message || "Could not read the label. Please try again.", "error");
  } finally {
    clearTimeout(longLabel);
    if (!outdated()) {
      labelButton.disabled = false;
      scanButton.disabled = false;
      retryButton.disabled = false;
    }
  }
}

// Puts the second part (all other words) into the result once it arrives, without
// redrawing the rest (Read aloud may be speaking it).
async function fillInOtherWords(first, wordsPart, outdated) {
  const words = (await wordsPart)?.words;
  // The date search may have redrawn the result meanwhile: fill in the newest one.
  const result = lastScan?.result;
  if (outdated() || !result?.reading || result.reading.read !== first.reading.read || result.reading.sides) return;
  const reading = {
    ...result.reading,
    wordsPending: false,
    other: words?.other || [],
    uncheckedLines: words?.uncheckedLines || [],
    wordsNote: words ? words.note : "The other words could not be read this time. Try Read the label again.",
  };
  const filled = { ...result, reading };
  if (recentScans[0]?.result === result) recentScans[0].result = filled;
  lastScan.result = filled;
  const old = resultContent.querySelector(".label-other");
  const fresh = renderLabelOther(reading);
  if (old && fresh) old.replaceWith(fresh);
  else if (fresh) resultContent.append(fresh);
  else old?.remove();
}

// Dates on a medicine strip are often pressed into the foil along its edge,
// sideways: on a real Imodium strip the expiry (EXPIRY: 08-2026) was missed by
// the upright read and read right, by both reads, with the photo turned 270°.
// When no date was found and the reader says something about one, the photo is
// read again turned both ways; a date is added only if the turned reads (each
// double-checked as usual) agree on its digits. 12 turned reads of 6 real strips
// invented no date. Not when part of the date is under torn foil: turning can't help.
let labelReads = 0;
const DATE_TOPIC = /date|expir|\bexp\b|batch|\blot\b|best before|use by|有效|日期|期限/i;
function needsDateSearch(reading) {
  return !reading.facts.some(([name]) => name === "Dates") && DATE_TOPIC.test(reading.unclear || "")
    && !/Part of the date is hidden/.test(reading.unclear);
}

async function turnedPhoto(image, degrees) {
  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.height;
  canvas.height = bitmap.width;
  const context = canvas.getContext("2d");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close?.();
  return canvasToJpeg(canvas, 0.9);
}

async function searchSidewaysDate(image, read, outdated) {
  const readings = await Promise.all([90, 270].map(async (degrees) => {
    try {
      return (await askCloud(await turnedPhoto(image, degrees), { label: "core" })).reading;
    } catch (error) {
      console.error("Sideways date search failed", error);
      return null;
    }
  }));
  const date = agreedDate(readings);
  const result = lastScan?.result;
  if (!date || outdated() || !result?.reading || result.reading.read !== read || result.reading.sides) return;
  const old = result.reading;
  // The reader's notes about the missing date go; other notes stay.
  const unclear = old.unclear.split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/date|expir|best before|use by|有效|日期/i.test(sentence)).join(" ");
  const reading = { ...old, facts: [...old.facts, ["Dates", date]], unclear };
  const updated = { ...result, reading };
  if (recentScans[0]?.result === result) recentScans[0].result = updated;
  lastScan.result = updated;
  const wasReading = activeSpeechMode === "description";
  if (wasReading) stopReading();
  renderResult(updated);
  setStatus("Found the date. It was printed sideways on the pack.", "success");
  if (wasReading) readAloud();
}

// One tip for a better photo, from what the label reading could not read (the
// reader writes notes like "hidden by a shiny glare"). In the 60 Carrefour photos:
// glare 7, covered 4, another side 17, cut off 3, blurry or tiny print most others.
const OUR_NOTES = /(I could not (read|double-check)[^.]*\.( Check it yourself\.| Try Read the label again\.)?|Some (numbers|text)[^.]*\.|Words with a dotted line[^.]*\.|The serving size does not match[^.]*\.)\s*/g;
function photoTip(reading) {
  const note = String(reading?.unclear || "").replace(OUR_NOTES, "");
  if (reading?.turn) return "The label is sideways. Turn the product so the words are upright, then take a new photo.";
  if (/glare|reflect|\bshin(e|y|ing)\b/i.test(note)) return "Tilt the product so the light doesn't shine on the label, then take a new photo.";
  if (/sticker|hand|finger|fold|covered/i.test(note)) return "Something covers part of the label. Move it, then take a new photo.";
  if (/(not|isn't) (shown|visible|on this side|on the front|printed on this)|back of|turned away|other side|printed on the (cup|bottle|box|bag|jar)|on the (back|bottom)\b/i.test(note)) {
    return "Some of it is on another side. Use Add another side.";
  }
  if (/cut off|edge/i.test(note)) return "Move back a little so the whole label fits in the photo.";
  if (/blur|tiny|too small|hard to read|not readable|unreadable/i.test(note)) return "Move closer and hold the phone still, then take a new photo.";
  return "";
}

// Two sides of one product read as one result: facts from either side, the
// first side's big words and table, all other words together.
const FACT_NOTES = { Dates: /I could not read the date[^.]*\.( Check it yourself\.)?\s*/g,
  Size: /I could not read the size[^.]*\.( Check it yourself\.)?\s*/g,
  Dose: /I could not read how much to take or use[^.]*\.( Check it yourself\.)?\s*/g };
const sameText = (left, right) => left.replace(/[⟦⟧\s]/g, "") === right.replace(/[⟦⟧\s]/g, "");
function mergeSides(first, second) {
  const facts = [...first.facts];
  for (const [name, value] of second.facts) {
    const index = facts.findIndex(([other]) => other === name);
    // Punctuation aside: one side may print "，" where the other has "・".
    const known = index < 0 ? "" : facts[index][1].replace(/[⟦⟧\s\p{P}]/gu, "");
    const added = value.replace(/[⟦⟧\s\p{P}]/gu, "");
    if (index < 0) facts.push([name, value]);
    // One side already says it, perhaps in fewer words ("無加糖" and "無加糖 無加膠"): keep the longer.
    else if (added.includes(known)) facts[index] = [name, value];
    else if (!known.includes(added)) facts[index] = [name, `${facts[index][1]} · ${value}`];
  }
  const tableRows = (reading) => reading.nutrition?.rows.length || 0;
  const other = [...first.other];
  for (const line of second.other) if (!other.some((known) => sameText(known, line))) other.push(line);
  let unclear = [first.unclear, second.unclear && `Other side: ${second.unclear}`].filter(Boolean).join(" ");
  // A note about a missing date, size or dose goes once the other side has it.
  for (const [name, pattern] of Object.entries(FACT_NOTES)) {
    if (!facts.some(([fact]) => fact === name)) continue;
    unclear = unclear.replace(pattern, "");
    // The reader's own sentence about it ("The exact date is not on this side") too.
    const topic = { Dates: /date|expir|best before|use by/i, Size: /\bsize\b|weight|volume/i, Dose: /dose|how much to take/i }[name];
    unclear = unclear.split(/(?<=[.!?])\s+/).filter((sentence) => !topic.test(sentence)).join(" ");
  }
  return {
    ...first,
    item: first.item || second.item,
    main: first.main.length ? first.main : second.main,
    facts,
    nutrition: tableRows(second) > tableRows(first) ? second.nutrition : first.nutrition,
    other,
    uncheckedLines: [...(first.uncheckedLines || []), ...(second.uncheckedLines || [])],
    unclear: unclear.replace(/Other side:\s*$/, "").trim(),
    turn: second.turn,
    wordsPending: false,
    sides: (first.sides || 1) + 1,
  };
}

// Two readings of the same product? Different brands (億光 and 啟信蛋品), or with no brand
// on one side, names and main words with nothing in common, mean a different product.
const BRAND_PIECES = (text) => {
  const plain = String(text || "").replace(/[⟦⟧]/g, "").toLowerCase();
  const pieces = new Set(plain.match(/[a-z0-9]{3,}/g) || []);
  const han = plain.replace(/[^\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/gu, "");
  for (let index = 0; index + 2 <= han.length; index += 1) pieces.add(han.slice(index, index + 2));
  return pieces;
};
const shareAny = (left, right) => [...BRAND_PIECES(left)].some((piece) => BRAND_PIECES(right).has(piece));
function sameProduct(first, second) {
  const brand = (reading) => reading.facts.find(([name]) => name === "Brand")?.[1] || "";
  // Nothing to compare (a side with only small print): trust the reader.
  if (!second.item && !second.main.length && !brand(second)) return true;
  // Any one match is enough: a brand can be "HEINZ" on one side and "亨氏" on the other.
  const nameWords = (reading) => new Set(String(reading.item || "").toLowerCase().match(/[a-z]{3,}/g) || []);
  const sharedName = [...nameWords(first)].some((word) => nameWords(second).has(word));
  // Brand, name and big words only: sizes ("公克") are on almost everything.
  const words = (reading) => [reading.item, brand(reading), ...reading.main].join(" ");
  return sharedName || shareAny(brand(first), brand(second)) || shareAny(words(first), words(second));
}

// "Add another side": read a new photo of the same product and add it to the result.
async function addAnotherSide(file) {
  if (!file || !lastScan?.result.reading) return;
  const run = scanRun;
  const outdated = () => run !== scanRun;
  stopReading();
  sideButton.disabled = true;
  labelButton.disabled = true;
  setStatus("Reading the other side…");
  try {
    const photo = await shrinkPhoto(file, LABEL_IMAGE_SIDE);
    const [core, text] = await Promise.all([
      askCloud(photo, { label: "core" }),
      askCloud(photo, { label: "text" }).catch(() => null),
    ]);
    if (outdated()) return;
    const side = core.reading || { item: "", main: [], facts: [], unclear: "", other: [] };
    side.other = text?.words?.other || side.other || [];
    side.uncheckedLines = text?.words?.uncheckedLines || [];
    if (!sameProduct(lastScan.result.reading, side)) {
      setStatus("This looks like a different product, so it was not added. Scan it on its own.", "warning");
      return;
    }
    const reading = mergeSides(lastScan.result.reading, side);
    const result = { ...lastScan.result, reading };
    renderResult(result);
    if (recentScans[0]?.result === lastScan.result) recentScans[0].result = result;
    lastScan.result = result;
    setStatus(`Added side ${reading.sides}.`, "success");
    resultContent.querySelector(".object-title")?.focus({ preventScroll: true });
    if (autoReadInput.checked) readAloud();
  } catch (error) {
    if (!outdated()) setStatus(error.message || "Could not read the other side. Please try again.", "error");
  } finally {
    if (!outdated()) {
      sideButton.disabled = false;
      labelButton.disabled = false;
    }
  }
}

const warmUpDetector = () => loadDetector().catch(() => {});
cameraButton.addEventListener("click", warmUpDetector);
photoButton.addEventListener("click", warmUpDetector);
cameraButton.addEventListener("click", () => {
  if (cameraStream) {
    capturePhoto();
  } else {
    startCamera();
  }
});
photoButton.addEventListener("click", () => photoInput.click());
photoInput.addEventListener("change", () => preparePhoto(photoInput.files?.[0]));
scanButton.addEventListener("click", () => scanImage());
retryButton.addEventListener("click", () => scanImage({ again: true }));
labelButton.addEventListener("click", readLabel);
sideButton.addEventListener("click", () => sideInput.click());
sideInput.addEventListener("change", () => {
  addAnotherSide(sideInput.files?.[0]);
  sideInput.value = "";
});
autoCaptureInput.addEventListener("change", () => {
  if (cameraStream) watchObjectCamera();
});
resultContent.addEventListener("click", (event) => {
  const word = wordElements.find((item) => item.element === event.target);
  if (word) speakWord(word);
});
textReadingPreview.addEventListener("click", (event) => {
  const word = textPreviewWords.find((item) => item.element === event.target);
  if (word) speakWord(word);
});
textCameraButton.addEventListener("click", () => {
  if (textCameraStream) {
    captureTextPhoto();
  } else {
    startTextCamera();
  }
});
textPhotoButton.addEventListener("click", () => textPhotoInput.click());
textPhotoInput.addEventListener("change", () => prepareTextPhoto(textPhotoInput.files?.[0]));
scanTextButton.addEventListener("click", scanTextImage);
copyTextButton.addEventListener("click", () => copyScannerText(hasWordsSelected()));
readTextButton.addEventListener("click", () => {
  if (activeSpeechMode === "text") stopReading();
  else readScannerText(hasWordsSelected());
});
recognizedText.addEventListener("input", updateTextScanControls);
recognizedText.addEventListener("select", updateTextScanControls);
document.addEventListener("selectionchange", updateTextScanControls);
readButton.addEventListener("click", readAloud);
stopButton.addEventListener("click", stopReading);
menuToggle.addEventListener("click", () => {
  const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
  featureMenu.hidden = isExpanded;
  menuToggle.setAttribute("aria-expanded", String(!isExpanded));
  menuToggle.setAttribute("aria-label", isExpanded ? "Open feature menu" : "Close feature menu");
});
for (const link of screenLinks) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    showAppScreen(link.dataset.screenTarget);
  });
}
document.addEventListener("click", (event) => {
  if (!event.target.closest(".feature-nav")) {
    closeFeatureMenu();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeFeatureMenu();
});
window.addEventListener("pagehide", () => {
  stopCamera();
  stopTextCamera();
});
function updateFontSizePreference() {
  document.querySelector("#fontSizeValue").value = `${fontSizeInput.value}px`;
  const fontSize = `${fontSizeInput.value}px`;
  resultContent.style.fontSize = fontSize;
  recognizedText.style.fontSize = fontSize;
  textReadingPreview.style.fontSize = fontSize;
}
// Letter spacing is set as a share of the font's average letter width, the way
// the British Dyslexia Association's Dyslexia Style Guide (2023) gives it:
// "ideally around 35% of the average letter width". Widths measured in Chrome
// (lowercase letters, weighted by how often they occur in English).
const AVERAGE_LETTER_WIDTH_EM = { atkinson: 0.48, lexend: 0.53, opendyslexic: 0.77 };

function updateLetterSpacingPreference() {
  const letterWidth = AVERAGE_LETTER_WIDTH_EM[readingFontInput.value] ?? AVERAGE_LETTER_WIDTH_EM.atkinson;
  const spacing = (Number(letterSpacingInput.value) / 100) * letterWidth;
  document.querySelector("#letterSpacingValue").value = `${letterSpacingInput.value}%`;
  resultContent.style.letterSpacing = `${spacing}em`;
  recognizedText.style.letterSpacing = `${spacing}em`;
  textReadingPreview.style.letterSpacing = `${spacing}em`;
}
function updateLineSpacingPreference() {
  document.querySelector("#lineSpacingValue").value = Number(lineSpacingInput.value).toFixed(1);
  for (const element of [resultContent, recognizedText, textReadingPreview]) {
    element.style.lineHeight = lineSpacingInput.value;
  }
}
function updateReadingFont() {
  document.documentElement.dataset.font = readingFontInput.value;
  updateLetterSpacingPreference(); // the spacing follows the new font's letter width
  // The new font changes where lines break; wait for it to load, then re-measure.
  document.fonts?.ready.then(refreshRuler);
}
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
function applyTint(tint) {
  document.documentElement.dataset.tint = tint;
  themeColorMeta.content = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
}
for (const option of document.querySelectorAll('input[name="tint"]')) {
  option.checked = option.value === document.documentElement.dataset.tint;
  option.addEventListener("change", () => {
    applyTint(option.value);
    try {
      localStorage.setItem("clearview-tint", option.value);
    } catch {
      // Storage can be blocked (private mode); the tint still applies for this visit.
    }
  });
}
applyTint(document.documentElement.dataset.tint || "cream");

// Read a page with: "online" (two cloud reads, far more accurate: 99–100% of characters
// against 86–99% on this phone in the 2026-12-04 test) or "phone" (Tesseract, private).
const ocrLanguagePicker = document.querySelector("#ocrLanguagePicker");
const pageReaderNote = document.querySelector("#pageReaderNote");
const pageReaderMode = () => document.querySelector('input[name="pageReader"]:checked')?.value || "online";
function showPageReaderChoice() {
  const online = pageReaderMode() === "online";
  ocrLanguagePicker.hidden = online; // the online reader finds the language itself
  pageReaderNote.textContent = online
    ? "The photo is sent online to be read. It is not saved."
    : "The photo stays on this phone.";
}
const savedPageReader = loadSetting("pageReader");
for (const option of document.querySelectorAll('input[name="pageReader"]')) {
  if (savedPageReader === "online" || savedPageReader === "phone") option.checked = option.value === savedPageReader;
  option.addEventListener("change", () => {
    saveSetting("pageReader", option.value);
    showPageReaderChoice();
  });
}
showPageReaderChoice();

const savedOcrLanguage = loadSetting("ocrLanguage");
for (const option of document.querySelectorAll('input[name="ocrLanguage"]')) {
  if (OCR_LANGUAGES[savedOcrLanguage]) option.checked = option.value === savedOcrLanguage;
  option.addEventListener("change", () => saveSetting("ocrLanguage", option.value));
}

for (const [name, input] of [
  ["fontSize", fontSizeInput],
  ["letterSpacingShare", letterSpacingInput], // "letterSpacing" held the old 0-4 scale
  ["speechRate", speechRateInput],
  ["rulerLines", rulerLinesInput],
  ["rulerAway", rulerAwayInput],
  ["lineSpacing", lineSpacingInput],
  ["readingFont", readingFontInput],
]) {
  const saved = loadSetting(name);
  if (saved !== null) input.value = saved;
  input.addEventListener("change", () => saveSetting(name, input.value));
}
for (const [name, input] of [["autoCapture", autoCaptureInput], ["autoRead", autoReadInput]]) {
  const saved = loadSetting(name);
  if (saved !== null) input.checked = saved === "on";
  input.addEventListener("change", () => saveSetting(name, input.checked ? "on" : "off"));
}
voiceChoice.addEventListener("change", () => {
  saveSetting("voice", voiceChoice.value === "" ? "" : speechVoices[Number(voiceChoice.value)]?.name || "");
  continueWithNewSettings("Voice changed; continuing from the current word.");
});

fontSizeInput.addEventListener("input", updateFontSizePreference);
letterSpacingInput.addEventListener("input", updateLetterSpacingPreference);
// While the slider moves, only the shown speed changes; speech restarts once it's let go.
speechRateInput.addEventListener("input", () => {
  document.querySelector("#speechRateValue").value = `${Number(speechRateInput.value).toFixed(1)}×`;
});
speechRateInput.addEventListener("change", updateReadingSpeechRate);
fontSizeInput.addEventListener("input", refreshRuler);
letterSpacingInput.addEventListener("input", refreshRuler);
lineSpacingInput.addEventListener("input", updateLineSpacingPreference);
lineSpacingInput.addEventListener("input", refreshRuler);
readingFontInput.addEventListener("change", updateReadingFont);
window.addEventListener("resize", refreshRuler);

rulerViewButton.addEventListener("click", () => setRulerView(!rulerView));
rulerPrevButton.addEventListener("click", () => moveRuler(rulerIndex - 1));
rulerNextButton.addEventListener("click", () => moveRuler(rulerIndex + 1));
rulerLinesInput.addEventListener("change", () => drawRuler(!activeSpeechMode || followReading));
rulerAwayInput.addEventListener("change", () => {
  textReadingPreview.dataset.away = rulerAwayInput.value;
});
textReadingPreview.addEventListener("click", (event) => {
  if (!rulerParts || rulerSize() === 0) return;
  const box = textReadingPreview.getBoundingClientRect();
  const y = event.clientY - box.top - textReadingPreview.clientTop + textReadingPreview.scrollTop;
  const index = rulerLines.findIndex((line) => y >= line.top - 8 && y <= line.bottom + 8);
  if (index >= 0) moveRuler(index);
});
textReadingPreview.addEventListener("keydown", (event) => {
  if (!rulerParts || rulerSize() === 0) return;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") moveRuler(rulerIndex + 1);
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") moveRuler(rulerIndex - 1);
  else return;
  event.preventDefault();
});

if ("speechSynthesis" in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
} else {
  readButton.disabled = true;
  voiceChoice.disabled = true;
}
updateFontSizePreference();
updateLetterSpacingPreference();
updateLineSpacingPreference();
updateReadingFont();
updateReadingSpeechRate();
updateTextScanControls();
