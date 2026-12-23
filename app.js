const STORAGE_KEY = "vo45_webos_m3u_v1";
const PHONE_IP_KEY = "vo45_phone_ip_v1";
const DEFAULT_PHONE_IP = "192.168.1.118";
let channels = [];
let hls = null;
const el = (id) => document.getElementById(id);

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
    status.textContent = "Liste boş. Telefondan çekiliyor veya URL girin.";
    return;
  }
  status.textContent = `${channels.length} kanal yüklendi`;
  channels.forEach((ch, i) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "focusable card";
    card.tabIndex = 0;
    card.innerHTML = `<div class="name">${ch.name}</div><div class="grp">${ch.group}</div>`;
    card.onclick = () => openChannel(i);
    grid.appendChild(card);
  });
}

function openChannel(index) {
  const ch = channels[index];
  if (!ch) return;
  el("listView").classList.add("hidden");
  el("playerView").classList.remove("hidden");
  el("nowPlaying").textContent = ch.name;
  el("playerErr").textContent = "";
  const video = el("video");
  if (hls) { hls.destroy(); hls = null; }
  if (ch.url.includes(".m3u8") && window.Hls && window.Hls.isSupported()) {
    hls = new window.Hls({ enableWorker: false });
    hls.loadSource(ch.url);
    hls.attachMedia(video);
  } else {
    video.src = ch.url;
    video.play().catch((e) => { el("playerErr").textContent = `Oynatılamadı: ${e.message}`; });
  }
  setTimeout(() => el("backBtn").focus(), 50);
}

function backToList() {
  const video = el("video");
  video.pause();
  video.removeAttribute("src");
  video.load();
  if (hls) { hls.destroy(); hls = null; }
  el("playerView").classList.add("hidden");
  el("listView").classList.remove("hidden");
  setTimeout(() => el("pullPhoneBtn").focus(), 50);
}

async function loadFromUrl() {
  const url = el("m3uUrl").value.trim();
  if (!url) return;
  el("status").textContent = "İndiriliyor...";
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    channels = parseM3u(await res.text());
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ url, channels }));
    renderChannels();
  } catch (err) {
    el("status").textContent = `URL yüklenemedi: ${err.message}`;
  }
}

async function pullFromPhone() {
  const ip = (el("phoneIp").value || DEFAULT_PHONE_IP).trim();
  localStorage.setItem(PHONE_IP_KEY, ip);
  el("status").textContent = `Telefondan alınıyor (${ip})...`;
  try {
    const res = await fetch(`http://${ip}:8080/payload.json`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    if (payload.m3uText && payload.m3uText.trim()) {
      channels = parseM3u(payload.m3uText);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: payload.url || "", channels }));
      renderChannels();
    } else if (payload.url) {
      el("m3uUrl").value = payload.url;
      await loadFromUrl();
    } else {
      el("status").textContent = "Telefonda kayıtlı URL veya M3U bulunamadı.";
    }
  } catch (err) {
    el("status").textContent = `Telefon bağlantısı hatası: ${err.message}`;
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

el("pullPhoneBtn").onclick = pullFromPhone;
el("loadUrlBtn").onclick = loadFromUrl;
el("fileBtn").onclick = () => el("m3uFile").click();
el("m3uFile").onchange = (e) => e.target.files[0] && loadFromFile(e.target.files[0]);
el("clearBtn").onclick = () => {
  localStorage.removeItem(STORAGE_KEY);
  channels = [];
  el("m3uUrl").value = "";
  renderChannels();
};
el("backBtn").onclick = backToList;

document.addEventListener("keydown", (e) => {
  const code = e.keyCode || e.which;
  if ((code === 461 || e.key === "XF86Back" || e.key === "Escape") && !el("playerView").classList.contains("hidden")) {
    e.preventDefault();
    backToList();
  }
});

const savedIp = localStorage.getItem(PHONE_IP_KEY) || DEFAULT_PHONE_IP;
el("phoneIp").value = savedIp;

const saved = localStorage.getItem(STORAGE_KEY);
if (saved) {
  try {
    const parsed = JSON.parse(saved);
    el("m3uUrl").value = parsed.url || "";
    channels = parsed.channels || [];
  } catch (_) {}
}
renderChannels();
setTimeout(() => {
  el("pullPhoneBtn").focus();
  if (!channels.length) pullFromPhone();
}, 300);
