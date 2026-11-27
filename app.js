"use strict";

/* ------------------------------------------------------------------ */
/* DOM refs                                                            */
/* ------------------------------------------------------------------ */
const statusEl = document.getElementById("status");
const boardImageEl = document.getElementById("boardImage");
const groupsEl = document.getElementById("groups");
const randomizeButton = document.getElementById("randomizeButton");
const playerCountEl = document.getElementById("playerCount");
const seedInputEl = document.getElementById("seedInput");
const copyLinkButton = document.getElementById("copyLinkButton");
const zoomBoardButton = document.getElementById("zoomBoardButton");
const downloadBoardButton = document.getElementById("downloadBoardButton");
const progressEl = document.getElementById("progress");
const progressBarEl = document.getElementById("progressBar");
const seedStampEl = document.getElementById("seedStamp");
const boardSideHintEl = document.getElementById("boardSideHint");
const lightboxEl = document.getElementById("lightbox");
const lightboxImgEl = lightboxEl.querySelector(".lightbox-img");

/* ------------------------------------------------------------------ */
/* Constants — slot geometry authored against the ORIGINAL board       */
/* resolution (asset_manifest.base_board_natural); scaled at runtime.  */
/* ------------------------------------------------------------------ */
/* Afav count scales with player count (house rule for small games);
 * fav stays 12 for all supported counts. */
const AFAV_COUNT_BY_PLAYERS = { 1: 6, 2: 6, 3: 8, 4: 10, 5: 10 };
const BOTTOM_FAV_COUNT = 12;
const AFAV_Y_OFFSET = 90;
const AFAV_MIDDLE_ROW_EXTRA_OFFSET = 50;
const FAV_X_OFFSET = 300;
const FAV_Y_OFFSET = 148;
const FAV_SLOT_W = 320;
const FAV_SLOT_H = 280;

const RAW_TOP_SLOTS = [
  [492, 160, 1132, 561],
  [2147, 160, 2787, 561],
  [99, 957, 739, 1358],
  [906, 957, 1546, 1358],
  [1731, 957, 2371, 1358],
  [2539, 957, 3179, 1358],
  [99, 1629, 739, 2030],
  [906, 1629, 1546, 2030],
  [1731, 1629, 2371, 2030],
  [2539, 1629, 3179, 2030],
];

const CATEGORY_LABELS = {
  afav: "Afav (board)",
  fav: "Fav (board)",
  bookAction: "Book Actions",
  fraction: "Fractions",
  SH: "SH Cards",
  spawn: "Spawn Tiles",
  bon: "Bonuses",
};

/* ------------------------------------------------------------------ */
/* Seeded RNG (xmur3 + mulberry32) — reproducible setups               */
/* ------------------------------------------------------------------ */
function xmur3(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i += 1) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngFor(...parts) {
  return mulberry32(xmur3(parts.join(":"))());
}

function randomSeed() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/* ------------------------------------------------------------------ */
/* Image cache + loading with progress                                 */
/* ------------------------------------------------------------------ */
const imageCache = new Map();

function loadImage(src, onLoaded) {
  if (imageCache.has(src)) {
    const cached = imageCache.get(src);
    if (onLoaded) onLoaded();
    return cached;
  }
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      if (onLoaded) onLoaded();
      resolve(image);
    };
    image.onerror = () => reject(new Error(`Failed to load ${src}`));
    image.decoding = "async";
    image.src = src;
  }).catch((err) => {
    imageCache.delete(src);
    throw err;
  });
  imageCache.set(src, promise);
  return promise;
}

function setProgress(done, total) {
  if (total <= 0) {
    progressEl.hidden = true;
    return;
  }
  progressEl.hidden = false;
  progressBarEl.style.width = `${Math.round((done / total) * 100)}%`;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */
function scaleSlot([x1, y1, x2, y2], sx, sy) {
  return [x1 * sx, y1 * sy, x2 * sx, y2 * sy];
}

function buildGridSlots({ left, top, cols, rows, cellW, cellH, gapX, gapY }) {
  const slots = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x1 = left + col * (cellW + gapX);
      const y1 = top + row * (cellH + gapY);
      slots.push([x1, y1, x1 + cellW, y1 + cellH]);
    }
  }
  return slots;
}

function pickCards(pool, count, rng) {
  if (!pool.length || count <= 0) return [];
  const items = [...pool];
  const picked = [];
  if (items.length >= count) {
    for (let i = 0; i < count; i += 1) {
      picked.push(items.splice(Math.floor(rng() * items.length), 1)[0]);
    }
    return picked;
  }
  for (let i = 0; i < count; i += 1) {
    picked.push(items[Math.floor(rng() * items.length)]);
  }
  return picked;
}

function drawImageFit(ctx, image, slot) {
  const [x1, y1, x2, y2] = slot;
  const targetW = x2 - x1;
  const targetH = y2 - y1;
  const targetRatio = targetW / targetH;
  const sourceRatio = image.width / image.height;

  let sx = 0;
  let sy = 0;
  let sw = image.width;
  let sh = image.height;
  if (sourceRatio > targetRatio) {
    sw = image.height * targetRatio;
    sx = (image.width - sw) / 2;
  } else {
    sh = image.width / targetRatio;
    sy = (image.height - sh) / 2;
  }
  ctx.drawImage(image, sx, sy, sw, sh, x1, y1, targetW, targetH);
}

/* Fill order chosen so partial setups stay visually balanced:
 * top pair -> middle row -> middle two of bottom row -> outer bottom. */
const AFAV_SLOT_PRIORITY = [0, 1, 2, 3, 4, 5, 7, 8, 6, 9];

async function composeBoard(manifest, afavEntries, favEntries, onLoaded) {
  const board = await loadImage(manifest.base_board, onLoaded);
  const natural = manifest.base_board_natural || { width: board.width, height: board.height };
  const sx = board.width / natural.width;
  const sy = board.height / natural.height;

  const topSlots = RAW_TOP_SLOTS.map((slot, index) => {
    let offset = AFAV_Y_OFFSET;
    if (index >= 2 && index <= 5) offset += AFAV_MIDDLE_ROW_EXTRA_OFFSET;
    return scaleSlot([slot[0], slot[1] + offset, slot[2], slot[3] + offset], sx, sy);
  });

  const lowerCards = buildGridSlots({
    left: 17, top: 2450, cols: 4, rows: 3,
    cellW: 748, cellH: 500, gapX: 64, gapY: 0,
  });
  const bottomSlots = lowerCards.map(([x1, y1]) =>
    scaleSlot(
      [x1 + FAV_X_OFFSET, y1 + FAV_Y_OFFSET,
       x1 + FAV_X_OFFSET + FAV_SLOT_W, y1 + FAV_Y_OFFSET + FAV_SLOT_H],
      sx, sy,
    ));

  const canvas = document.createElement("canvas");
  canvas.width = board.width;
  canvas.height = board.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(board, 0, 0);

  const afavImages = await Promise.all(afavEntries.map((e) => loadImage(e.card, onLoaded)));
  afavImages.forEach((img, idx) => drawImageFit(ctx, img, topSlots[AFAV_SLOT_PRIORITY[idx]]));

  const favImages = await Promise.all(favEntries.map((e) => loadImage(e.card, onLoaded)));
  favImages.forEach((img, idx) => drawImageFit(ctx, img, bottomSlots[idx]));

  return { canvas, dataUrl: canvas.toDataURL("image/jpeg", 0.9) };
}

/* ------------------------------------------------------------------ */
/* Setup picks grid                                                    */
/* ------------------------------------------------------------------ */
function countsForPlayers(playerCount) {
  return {
    bookAction: 3,
    fraction: playerCount + 1,
    SH: playerCount + 1,
    spawn: 6,
    bon: playerCount + 3,
  };
}

function renderGroups(entriesByCategory, counts, onReroll) {
  groupsEl.innerHTML = "";

  Object.entries(entriesByCategory).forEach(([category, cards]) => {
    const group = document.createElement("article");
    group.className = "group";

    const head = document.createElement("div");
    head.className = "group-head";

    const title = document.createElement("h3");
    title.textContent = CATEGORY_LABELS[category] || category;

    const headRight = document.createElement("div");
    headRight.className = "group-head-right";

    const countEl = document.createElement("span");
    countEl.className = "group-count";
    countEl.textContent = `${counts[category]} cards`;

    const reroll = document.createElement("button");
    reroll.type = "button";
    reroll.className = "btn btn-mini";
    reroll.title = `Reroll only ${CATEGORY_LABELS[category] || category}`;
    reroll.textContent = "↻";
    reroll.addEventListener("click", () => onReroll(category));

    headRight.append(countEl, reroll);
    head.append(title, headRight);
    group.appendChild(head);

    const grid = document.createElement("div");
    grid.className = "card-grid";
    cards.forEach((entry) => {
      const image = document.createElement("img");
      image.src = entry.thumb;
      image.alt = `${CATEGORY_LABELS[category] || category} card`;
      image.loading = "lazy";
      image.addEventListener("click", () => openLightbox(entry.card));
      grid.appendChild(image);
    });
    group.appendChild(grid);
    groupsEl.appendChild(group);
  });
}

/* ------------------------------------------------------------------ */
/* Lightbox                                                            */
/* ------------------------------------------------------------------ */
function openLightbox(src) {
  lightboxImgEl.src = src;
  lightboxEl.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  lightboxEl.hidden = true;
  document.body.style.overflow = "";
}

lightboxEl.addEventListener("click", (e) => {
  if (e.target !== lightboxImgEl) closeLightbox();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !lightboxEl.hidden) closeLightbox();
});

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */
let manifestPromise = null;
let lastState = null; // { seed, players, nonces }

function getManifest() {
  if (!manifestPromise) {
    manifestPromise = fetch("asset_manifest.json", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`Manifest request failed (${r.status}).`);
        return r.json();
      })
      .catch((err) => {
        manifestPromise = null;
        throw err;
      });
  }
  return manifestPromise;
}

/* Nonces ride in the URL so a share link reproduces the EXACT setup even
   after per-group rerolls. Encoding: "n=0,1,0,2,1,0,0,0,0" — position 0..6 are
   the CATEGORY order, 7=afav, 8=fav. All-zero (default) is omitted. */
const NONCE_ORDER = [...Object.keys(countsForPlayers(4)), "afav", "fav"];

function encodeNonces(nonces) {
  const parts = NONCE_ORDER.map((c) => nonces[c] || 0);
  return parts.some((n) => n !== 0) ? parts.join(",") : "";
}

function decodeNonces(raw) {
  const nonces = {};
  if (!raw) return nonces;
  raw.split(",").forEach((v, i) => {
    const key = NONCE_ORDER[i];
    if (key) nonces[key] = Number(v) || 0;
  });
  return nonces;
}

function syncUrl(seed, players, nonces) {
  const url = new URL(window.location.href);
  url.searchParams.set("seed", seed);
  url.searchParams.set("players", String(players));
  const enc = encodeNonces(nonces || {});
  if (enc) url.searchParams.set("n", enc);
  else url.searchParams.delete("n");
  window.history.replaceState(null, "", url);
}

async function generate(state) {
  const { seed, players, nonces } = state;
  randomizeButton.disabled = true;
  statusEl.textContent = "Randomizing…";
  statusEl.classList.remove("status-error");

  try {
    const manifest = await getManifest();
    const counts = countsForPlayers(players);

    const afavCount = AFAV_COUNT_BY_PLAYERS[players] || 10;
    const boardPoolCount = { afav: afavCount, fav: BOTTOM_FAV_COUNT };
    const pickCounts = { ...boardPoolCount, ...counts };

    const picked = {};
    Object.entries(pickCounts).forEach(([category, count]) => {
      const pool = manifest.categories[category] || [];
      const rng = rngFor(seed, category, nonces[category] || 0);
      picked[category] = pickCards(pool, count, rng);
    });

    const total = afavCount + BOTTOM_FAV_COUNT + 1; // + base board
    let loaded = 0;
    setProgress(0, total);
    const { dataUrl } = await composeBoard(
      manifest, picked.afav, picked.fav, () => setProgress((loaded += 1), total),
    );
    setProgress(0, 0);

    boardImageEl.src = dataUrl;
    boardImageEl.hidden = false;
    zoomBoardButton.hidden = false;
    downloadBoardButton.hidden = false;

    renderGroups(
      Object.fromEntries(Object.keys(counts).map((c) => [c, picked[c]])),
      counts,
      (category) => {
        if (randomizeButton.disabled) return; // ignore rerolls mid-generation
        nonces[category] = (nonces[category] || 0) + 1;
        generate(state);
      },
    );

    lastState = state;
    syncUrl(seed, players, nonces);
    seedStampEl.textContent = `Seed ${seed} · ${players} player${players > 1 ? "s" : ""} — same seed reproduces this exact setup.`;
    const sideNote = {
      1: "official board: use the <strong>1–3 player side</strong>. 6 of 10 afav slots used.",
      2: "official board: use the <strong>1–3 player side</strong> (rulebook, 2-player game). 6 of 10 afav slots used.",
      3: "official board: 3–5 side recommended; 1–3 side is a tighter variant. 8 of 10 afav slots used.",
      4: "official board: 3–5 player side.",
      5: "official board: 3–5 player side.",
    }[players];
    if (sideNote) {
      boardSideHintEl.innerHTML = `Afav × ${afavCount}, fav × ${BOTTOM_FAV_COUNT} · ${sideNote} ` +
        '<a href="https://bghub.org/r/ageofinnovation.pdf" target="_blank" rel="noopener">rulebook</a> · ' +
        '<a href="https://boardgamegeek.com/boardgame/383179/age-innovation/images" target="_blank" rel="noopener">board photos (BGG)</a>';
      boardSideHintEl.hidden = false;
    } else {
      boardSideHintEl.hidden = true;
    }
    copyLinkButton.hidden = false;
    statusEl.textContent = "Setup generated.";
  } catch (error) {
    statusEl.textContent = `Error: ${error.message} Try again.`;
    statusEl.classList.add("status-error");
    setProgress(0, 0);
  } finally {
    randomizeButton.disabled = false;
  }
}

function startRandomize(explicitSeed, baseNonces) {
  const players = Number(playerCountEl.value || 2);
  localStorage.setItem("aoi.players", String(players));
  const seed = (explicitSeed || seedInputEl.value.trim() || randomSeed()).trim();
  seedInputEl.value = seed;

  // Clicking Randomize again must change the result even with the same seed,
  // so bump every nonce when the seed is unchanged; a fresh seed starts clean.
  // baseNonces (from ?n= on load) seed the starting nonces for a shared link.
  const same = lastState && lastState.seed === seed;
  const bump = (c) => (same ? (lastState.nonces[c] || 0) + 1 : (baseNonces && baseNonces[c]) || 0);
  const nonces = {};
  [...Object.keys(countsForPlayers(players)), "afav", "fav"].forEach((c) => {
    nonces[c] = bump(c);
  });

  return generate({ seed, players, nonces });
}

/* ------------------------------------------------------------------ */
/* Wire-up                                                             */
/* ------------------------------------------------------------------ */
randomizeButton.addEventListener("click", () => startRandomize());

playerCountEl.addEventListener("change", () => {
  localStorage.setItem("aoi.players", playerCountEl.value);
});

copyLinkButton.addEventListener("click", async () => {
  syncUrl(seedInputEl.value, playerCountEl.value, lastState && lastState.nonces);
  try {
    await navigator.clipboard.writeText(window.location.href);
    copyLinkButton.textContent = "Copied!";
  } catch {
    copyLinkButton.textContent = window.location.href;
  }
  setTimeout(() => { copyLinkButton.textContent = "Copy share link"; }, 1500);
});

zoomBoardButton.addEventListener("click", () => {
  if (!boardImageEl.hidden) openLightbox(boardImageEl.src);
});

boardImageEl.addEventListener("click", () => {
  if (!boardImageEl.hidden) openLightbox(boardImageEl.src);
});

downloadBoardButton.addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = `aoi-setup-${seedInputEl.value || "random"}.jpg`;
  link.href = boardImageEl.src;
  link.click();
});

window.addEventListener("keydown", (e) => {
  if ((e.key === "r" || e.key === "R") && !e.metaKey && !e.ctrlKey &&
      document.activeElement &&
      !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName) &&
      !randomizeButton.disabled && lightboxEl.hidden) {
    startRandomize();
  }
});

window.addEventListener("DOMContentLoaded", () => {
  const params = new URL(window.location.href).searchParams;
  const storedPlayers = localStorage.getItem("aoi.players");
  const urlPlayers = params.get("players");
  const players = urlPlayers || storedPlayers || "2";
  if ([...playerCountEl.options].some((o) => o.value === players)) {
    playerCountEl.value = players;
  }
  startRandomize(params.get("seed") || undefined, decodeNonces(params.get("n")));
});
