const STORAGE_KEY = "vo45_webos_m3u_v1";
let channels = [];
let hls = null;
let currentFocusIndex = 0;

const el = (id) => document.getElementById(id);

function getFocusableElements() {
  const activeRoot = !el("playerView").classList.contains("hidden")
    ? el("playerView")
    : el("listView");
  return Array.from(activeRoot.querySelectorAll(".focusable")).filter((node) => {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

function setFocusIndex(idx) {
  const items = getFocusableElements();
  if (!items.length) return;
  currentFocusIndex = ((idx % items.length) + items.length) % items.length;
  items.forEach((node, i) => {
    node.classList.toggle("tv-focused", i === currentFocusIndex);
  });
  const target = items[currentFocusIndex];
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: "smooth", block: "center" });
}

function moveFocusByDirection(keyCode) {
  const items = getFocusableElements();
  if (!items.length) return;

  const current = items[currentFocusIndex] || items[0];
  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let bestIdx = -1;
  let bestScore = Infinity;

  items.forEach((node, i) => {
    if (i === currentFocusIndex) return;
    const r = node.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (keyCode === 37) { // Left
      valid = dx < -10;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 2.5;
    } else if (keyCode === 39) { // Right
      valid = dx > 10;
      primary = Math.abs(dx);
      secondary = Math.abs(dy) * 2.5;
    } else if (keyCode === 38) { // Up
      valid = dy < -10;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2.5;
    } else if (keyCode === 40) { // Down
      valid = dy > 10;
      primary = Math.abs(dy);
      secondary = Math.abs(dx) * 2.5;
    }

    if (valid) {
      const score = primary + secondary;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  });

  if (bestIdx !== -1) {
    setFocusIndex(bestIdx);
  } else if (keyCode === 39 || keyCode === 40) {
    setFocusIndex(currentFocusIndex + 1);
  } else if (keyCode === 37 || keyCode === 38) {
    setFocusIndex(currentFocusIndex - 1);
  }
}

function parseM3u(text) {
  const lines = text.split(/\r?\n/);
  const list = [];
  let pendingName = "";
  let pendingGroup = "Genel";

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXTINF:")) {
      const grp = line.match(/group-title="([^"]*)"/i);
      pendingGroup = grp && grp[1] ? grp[1] : "Genel";
      const idx = line.lastIndexOf(",");
      pendingName = idx !== -1 ? line.slice(idx + 1).trim() : "Kanal";
    } else if (!line.startsWith("#")) {
      list.push({ name: pendingName || "Kanal", group: pendingGroup, url: line });
      pendingName = "";
      pendingGroup = "Genel";
    }
  }
  return list;
}

function renderChannels() {
  const grid = el("channelGrid");
  const status = el("status");
  grid.innerHTML = "";

  if (!channels.length) {
    status.textContent = "Liste boş. URL girin veya M3U dosyası yükleyin.";
    setFocusIndex(0);
    return;
  }
  status.textContent = `${channels.length} kanal yüklendi`;

  channels.forEach((ch, i) => {
    const card = document.createElement("button");
    card.className = "focusable card";
    card.tabIndex = 0;
    card.innerHTML = `<div class="name">${ch.name}</div><div class="grp">${ch.group}</div>`;
    card.onclick = () => openChannel(i);
    grid.appendChild(card);
  });
  setFocusIndex(0);
}

function openChannel(index) {
  const ch = channels[index];
  if (!ch) return;

  el("listView").classList.add("hidden");
  el("playerView").classList.remove("hidden");
  el("nowPlaying").textContent = ch.name;
  el("playerErr").textContent = "";

  const video = el("video");
  if (hls) {
    hls.destroy();
    hls = null;
  }

  if (ch.url.includes(".m3u8") && window.Hls && window.Hls.isSupported()) {
    hls = new window.Hls({ enableWorker: false });
    hls.loadSource(ch.url);
    hls.attachMedia(video);
    hls.on(window.Hls.Events.ERROR, (_, data) => {
      if (data.fatal) {
        el("playerErr").textContent = `HLS Hatası: ${data.type} / ${data.details}`;
      }
    });
  } else {
    video.src = ch.url;
    video.play().catch((e) => {
      el("playerErr").textContent = `Oynatılamadı: ${e.message}`;
    });
  }
  setFocusIndex(0);
}

function backToList() {
  const video = el("video");
  video.pause();
  video.removeAttribute("src");
  video.load();
  if (hls) {
    hls.destroy();
    hls = null;
  }
  el("playerView").classList.add("hidden");
  el("listView").classList.remove("hidden");
  setFocusIndex(0);
}

async function loadFromUrl() {
  const url = el("m3uUrl").value.trim();
  if (!url) return;
  el("status").textContent = "İndiriliyor...";
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    channels = parseM3u(text);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ url, channels }));
    renderChannels();
  } catch (err) {
    el("status").textContent = `URL yüklenemedi: ${err.message}`;
  }
}

function loadFromFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    channels = parseM3u(String(reader.result || ""));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: "", channels }));
    renderChannels();
  };
  reader.readAsText(file);
}

el("loadUrlBtn").onclick = loadFromUrl;
el("fileLabel").onclick = () => el("m3uFile").click();
el("m3uFile").onchange = (e) => e.target.files[0] && loadFromFile(e.target.files[0]);
el("clearBtn").onclick = () => {
  localStorage.removeItem(STORAGE_KEY);
  channels = [];
  el("m3uUrl").value = "";
  renderChannels();
};
el("backBtn").onclick = backToList;

document.addEventListener("keydown", (e) => {
  const code = e.keyCode;
  if (code === 461 || e.key === "XF86Back" || e.key === "Escape") {
    if (!el("playerView").classList.contains("hidden")) {
      e.preventDefault();
      backToList();
    }
    return;
  }

  if ([37, 38, 39, 40].includes(code)) {
    const active = document.activeElement;
    if (active && active.tagName === "INPUT" && (code === 37 || code === 39)) {
      return;
    }
    e.preventDefault();
    moveFocusByDirection(code);
    return;
  }

  if (code === 13) {
    const items = getFocusableElements();
    const target = items[currentFocusIndex];
    if (target && document.activeElement !== target) {
      e.preventDefault();
      target.click();
    }
  }
});

const saved = localStorage.getItem(STORAGE_KEY);
if (saved) {
  try {
    const parsed = JSON.parse(saved);
    el("m3uUrl").value = parsed.url || "";
    channels = parsed.channels || [];
  } catch (_) {}
}
renderChannels();
setTimeout(() => setFocusIndex(0), 100);
