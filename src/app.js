const APP_PROFILE = (typeof window !== "undefined" && (window.__APP_PROFILE__ === "friend" || (typeof location !== "undefined" && new URLSearchParams(location.search).get("profile") === "friend"))) ? "friend" : "owner";
const IS_FRIEND_APP = APP_PROFILE === "friend";

const EMBEDDED_PRESETS = __EMBEDDED_PRESETS__;
const ENCRYPTED_ACCOUNTS = __ENCRYPTED_ACCOUNTS__;

const PRESETS_CACHE_KEY = "jp2027_presets_cache";
const AUTH_STORAGE_KEY = "jp2027_unlocked_auth";
const AUTH_PBKDF2_ITERATIONS = 120000;
const DEFAULT_FIREBASE_CONFIG = {
  databaseURL: "https://hokkaido-trip-2fcb8-default-rtdb.asia-southeast1.firebasedatabase.app",
  roomId: "hokkaido-2027",
};
const CLOUD_CONFIG_KEY = "jp2027_firebase_config";
const AI_TRANSIT_CACHE_KEY = "jp2027_ai_transit";
const AI_TIMELINES_KEY = "jp2027_ai_timelines";
const ALT_CHOICES_KEY = "jp2027_alt_choices";
const PRIVATE_TIMELINES_KEY = IS_FRIEND_APP ? "jp2027_friend_private_timelines" : "jp2027_owner_private_timelines";
const AI_DAILY_NOTES_KEY = IS_FRIEND_APP ? "jp2027_friend_ai_daily_notes" : "jp2027_ai_daily_notes";
const AI_TOMORROW_NOTES_KEY = IS_FRIEND_APP ? "jp2027_friend_ai_tomorrow_notes" : "jp2027_ai_tomorrow_notes";
const DRIFT_ICE_CACHE_KEY = "jp2027_ai_drift_ice_4d";
const CHECKED_STORAGE_KEY = IS_FRIEND_APP ? "jp2027_friend_checked" : "jp2027_checked";

const CLOUD_PATHS = {
  privateTimelines: IS_FRIEND_APP ? "friend/timelines" : "ownerPrivateTimelines",
  aiNotes: IS_FRIEND_APP ? "friend/aiNotes" : "aiNotes",
  aiTomorrow: IS_FRIEND_APP ? "friend/aiTomorrow" : "aiTomorrow",
  checkedItems: IS_FRIEND_APP ? "friend/checkedItems" : "checkedItems",
};

let activePresets = EMBEDDED_PRESETS;
let CITIES = {};
let HOTELS = [];
let TICKETS = [];
let DAYS = [];
let CORRIDORS = [];
let BACKUP_POOL = [];
let TRIP_START = IS_FRIEND_APP ? "2027-02-10" : "2027-02-07";
let TRIP_END = IS_FRIEND_APP ? "2027-02-25" : "2027-02-28";

function isValidPresetBundle(p) {
  return !!(
    p &&
    typeof p === "object" &&
    p.cities &&
    typeof p.cities === "object" &&
    Array.isArray(p.hotels) &&
    p.hotels.length > 0 &&
    Array.isArray(p.tickets) &&
    p.tickets.length > 0 &&
    Array.isArray(p.days) &&
    p.days.length > 0 &&
    Array.isArray(p.corridors) &&
    p.corridors.length > 0
  );
}

function stripLoginHintForFriend(text) {
  return String(text || "").replace(/（[^（）]*登录后[^（）]*）/g, "").replace(/\([^()]*登录后[^()]*\)/g, "");
}

function resolvePresetsForProfile(rawPresets, profile) {
  const isFriend = profile === "friend";
  const matchProfile = (arr) => !Array.isArray(arr) || arr.includes(profile);

  CITIES = rawPresets.cities || {};

  HOTELS = (rawPresets.hotels || [])
    .filter((h) => matchProfile(h.profiles))
    .map((h) => {
      const copy = Object.assign({}, h);
      if (isFriend) {
        copy.note = copy.friendNote || copy.note || "";
        delete copy.warningNote;
        copy.cancelDeadline = null;
        copy.cancelDeadlineTime = null;
        copy.hasSecret = false;
      }
      return copy;
    });

  TICKETS = (rawPresets.tickets || [])
    .filter((t) => matchProfile(t.profiles))
    .map((t) => {
      const copy = Object.assign({}, t);
      if (isFriend) {
        copy.note = copy.friendNote || copy.note || "";
        copy.cancelDeadline = null;
        copy.hasSecret = false;
      }
      return copy;
    });

  CORRIDORS = (rawPresets.corridors || [])
    .filter((c) => matchProfile(c.profiles))
    .map((c) => Object.assign({}, c));

  BACKUP_POOL = Array.isArray(rawPresets.backupPool)
    ? rawPresets.backupPool.map((b) => {
        const copy = Object.assign({}, b);
        if (copy.cityKey === "Biei") copy.cityKey = "BieiFurano";
        return copy;
      })
    : [];

  DAYS = (rawPresets.days || [])
    .filter((d) => matchProfile(d.profiles))
    .map((d) => {
      const copy = Object.assign({}, d);
      if (isFriend && d.isBridgeDay && d.friendMeta) {
        Object.assign(copy, d.friendMeta);
      } else if (isFriend && d.friendNotes) {
        copy.notes = d.friendNotes;
      }
      const rawTl = Array.isArray(d.timeline) ? d.timeline : [];
      copy.timeline = rawTl
        .filter((item) => !item.scope || item.scope === "shared" || item.scope === profile)
        .map((item) => {
          const it = Object.assign({}, item);
          if (isFriend && it.detail) {
            it.detail = stripLoginHintForFriend(it.detail);
          }
          return it;
        });
      return copy;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  if (DAYS.length > 0) {
    TRIP_START = DAYS[0].date;
    TRIP_END = DAYS[DAYS.length - 1].date;
  }
}

try {
  const cachedPresetsRaw = localStorage.getItem(PRESETS_CACHE_KEY);
  if (cachedPresetsRaw) {
    const parsedPresets = JSON.parse(cachedPresetsRaw);
    if (
      isValidPresetBundle(parsedPresets) &&
      Number(parsedPresets.updatedAt || 0) > Number(EMBEDDED_PRESETS.updatedAt || 0)
    ) {
      activePresets = parsedPresets;
    }
  }
} catch (e) {}

resolvePresetsForProfile(activePresets, APP_PROFILE);

function getDefaultDate() {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return todayStr >= TRIP_START && todayStr <= TRIP_END ? todayStr : TRIP_START;
}

function formatDateTimeStamp(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const mi = String(dt.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

const DEFAULT_GEMINI_MODEL = "gemini-helium";
const VALID_GEMINI_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-neon",
];
const MODEL_MIGRATED_KEY = "jp2027_model_migrated_helium_v1";

let state = {
  activeTab: "itinerary",
  selectedDate: getDefaultDate(),
  bookingFilter: "all",
  checkedItems: {},
  weatherCache: {},
  transitWeather: {},
  transitUpdatedAt: null,
  selectedDeadlineCheck: null,
  geminiApiKey: "",
  geminiModel: DEFAULT_GEMINI_MODEL,
  aiDeadlineCache: {},
  aiDeadlineLoading: false,
  aiTransitAdvice: null,
  aiTransitLoading: false,
  pendingAiAction: null,
  replanSpotStates: {},
  replanLoading: false,
  replanResult: null,
  replanPreview: null,
  replanFollowupOpen: false,
  aiTimelines: {},
  altChoices: {},
  privateTimelines: {},
  unlockedAuth: null,
  driftIceWeather: null,
  driftIceLoading: false,
  aiDriftIce: null,
  aiDriftIceLoading: false,
  aiDailyNotes: {},
  aiDailyNotesLoading: {},
  aiTomorrowNotes: {},
  aiTomorrowNotesLoading: {},
  mealModalCtx: null,
  mealSelectedTags: [],
  mealView: "form",
  mealLoading: false,
  mealResults: null,
  mealSelectedIdx: -1,
  mealError: null,
  mealUsedSearch: true,
  walkGuideMode: "list",
  walkGuideSelectedIdx: 0,
  simTimeEnabled: false,
  simTimeMinutes: null,
  tlNowPillOpen: false,
  backupCategory: "all",
  backupOpenNow: false,
  backupNoReserve: false,
  backupCardOk: false,
  backupScope: "all",
  backupShowScheduled: false,
  backupTeammateOnly: false,
  backupShowExcluded: false,
  backupGeo: null,
  backupGeoStatus: "",
  backupAnchorKey: "auto",
};

let walkGuideMapInst = null;
let walkGuideMarkers = [];

let cloudConfig = {
  databaseURL: DEFAULT_FIREBASE_CONFIG.databaseURL,
  roomId: DEFAULT_FIREBASE_CONFIG.roomId,
};
let cloudStatus = {
  state: "unconfigured",
  lastSyncedAt: null,
  message: "未配置云端数据库（当前仅保存在本地浏览器）",
};

try {
  const savedCloud = localStorage.getItem(CLOUD_CONFIG_KEY);
  if (savedCloud) {
    const pc = JSON.parse(savedCloud);
    if (pc && typeof pc === "object") {
      const savedUrl = (pc.databaseURL || "").trim().replace(/\/+$/, "");
      if (savedUrl) cloudConfig.databaseURL = savedUrl;
      cloudConfig.roomId = (pc.roomId || DEFAULT_FIREBASE_CONFIG.roomId).trim() || "hokkaido-2027";
    }
  }
  const savedTransitAi = localStorage.getItem(AI_TRANSIT_CACHE_KEY);
  if (savedTransitAi) {
    const pt = JSON.parse(savedTransitAi);
    if (pt && typeof pt === "object" && !pt.error) state.aiTransitAdvice = pt;
  }
} catch (e) {}

function getCloudBaseUrl() {
  const url = (cloudConfig.databaseURL || "").trim().replace(/\/+$/, "");
  const room = (cloudConfig.roomId || "hokkaido-2027").trim().replace(/[^a-zA-Z0-9_-]/g, "");
  return url && room ? `${url}/trips/${encodeURIComponent(room)}` : null;
}

function updateCloudIndicator() {
  const dot = document.getElementById("cloud-sync-dot");
  if (dot) {
    if (!getCloudBaseUrl()) {
      dot.className = "w-1.5 h-1.5 rounded-full bg-slate-400";
    } else if (cloudStatus.state === "synced") {
      dot.className = "w-1.5 h-1.5 rounded-full bg-emerald-400";
    } else if (cloudStatus.state === "syncing") {
      dot.className = "w-1.5 h-1.5 rounded-full bg-sky-300 animate-pulse";
    } else {
      dot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
    }
  }
  const bar = document.getElementById("cloud-sync-status-bar");
  if (bar) {
    const icon = !getCloudBaseUrl()
      ? "⚪"
      : cloudStatus.state === "synced"
      ? "🟢"
      : cloudStatus.state === "syncing"
      ? "🔄"
      : "🟡";
    const timeStr = cloudStatus.lastSyncedAt ? ` · 上次同步 ${cloudStatus.lastSyncedAt}` : "";
    bar.textContent = `${icon} ${cloudStatus.message}${timeStr}`;
  }
}

async function pushToCloud(subPath, data) {
  const base = getCloudBaseUrl();
  if (!base) return;
  const endpoint = `${base}/${subPath}.json`;
  cloudStatus.state = "syncing";
  updateCloudIndicator();
  try {
    const method = data === null ? "DELETE" : "PUT";
    const res = await fetch(endpoint, {
      method,
      headers: method === "PUT" ? { "Content-Type": "application/json" } : undefined,
      body: method === "PUT" ? JSON.stringify(data) : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await fetch(`${base}/updatedAt.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Date.now()),
    }).catch(() => {});
    cloudStatus.state = "synced";
    cloudStatus.lastSyncedAt = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    cloudStatus.message = "已同步至云端";
  } catch (e) {
    cloudStatus.state = "error";
    cloudStatus.message = `云同步失败（已存本地）：${e.message}`;
  } finally {
    updateCloudIndicator();
  }
}

async function pullAllFromCloud(silent = true) {
  const base = getCloudBaseUrl();
  if (!base) {
    cloudStatus.state = "unconfigured";
    cloudStatus.message = "未配置云端数据库（当前仅保存在本地浏览器）";
    updateCloudIndicator();
    if (!silent) showToast("请先填写 Firebase Database URL");
    return false;
  }
  cloudStatus.state = "syncing";
  cloudStatus.message = "正在从云端拉取...";
  updateCloudIndicator();
  try {
    const res = await fetch(`${base}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();
    if (remote && typeof remote === "object") {
      let hasChanged = false;

      if (
        isValidPresetBundle(remote.presets) &&
        Number(remote.presets.updatedAt || 0) >= Number(activePresets.updatedAt || 0)
      ) {
        const nextPresetsStr = JSON.stringify(remote.presets);
        if (nextPresetsStr !== JSON.stringify(activePresets)) {
          activePresets = remote.presets;
          resolvePresetsForProfile(activePresets, APP_PROFILE);
          if (!DAYS.some((d) => d.date === state.selectedDate)) {
            state.selectedDate = getDefaultDate();
          }
          try {
            localStorage.setItem(PRESETS_CACHE_KEY, nextPresetsStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      if (remote.timelines && typeof remote.timelines === "object") {
        const nextStr = JSON.stringify(remote.timelines);
        if (nextStr !== JSON.stringify(state.aiTimelines || {})) {
          state.aiTimelines = Object.assign({}, remote.timelines);
          try {
            localStorage.setItem(AI_TIMELINES_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      if (remote.altChoices && typeof remote.altChoices === "object") {
        const nextStr = JSON.stringify(remote.altChoices);
        if (nextStr !== JSON.stringify(state.altChoices || {})) {
          state.altChoices = Object.assign({}, remote.altChoices);
          try {
            localStorage.setItem(ALT_CHOICES_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      const remotePrivateTl = IS_FRIEND_APP
        ? remote.friend && remote.friend.timelines
        : remote.ownerPrivateTimelines;
      if (remotePrivateTl && typeof remotePrivateTl === "object") {
        const nextStr = JSON.stringify(remotePrivateTl);
        if (nextStr !== JSON.stringify(state.privateTimelines || {})) {
          state.privateTimelines = Object.assign({}, remotePrivateTl);
          try {
            localStorage.setItem(PRIVATE_TIMELINES_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      if (remote.driftIce && typeof remote.driftIce === "object") {
        const nextStr = JSON.stringify(remote.driftIce);
        if (nextStr !== JSON.stringify(state.aiDriftIce || null)) {
          state.aiDriftIce = remote.driftIce;
          try {
            localStorage.setItem(DRIFT_ICE_CACHE_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      if (remote.trafficAi && typeof remote.trafficAi === "object") {
        const nextStr = JSON.stringify(remote.trafficAi);
        if (nextStr !== JSON.stringify(state.aiTransitAdvice || null)) {
          state.aiTransitAdvice = remote.trafficAi;
          try {
            localStorage.setItem(AI_TRANSIT_CACHE_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      const remoteNotes = IS_FRIEND_APP
        ? remote.friend && remote.friend.aiNotes
        : remote.aiNotes;
      if (remoteNotes && typeof remoteNotes === "object") {
        const nextStr = JSON.stringify(remoteNotes);
        if (nextStr !== JSON.stringify(state.aiDailyNotes || {})) {
          state.aiDailyNotes = Object.assign({}, remoteNotes);
          try {
            localStorage.setItem(AI_DAILY_NOTES_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      const remoteTomorrow = IS_FRIEND_APP
        ? remote.friend && remote.friend.aiTomorrow
        : remote.aiTomorrow;
      if (remoteTomorrow && typeof remoteTomorrow === "object") {
        const nextStr = JSON.stringify(remoteTomorrow);
        if (nextStr !== JSON.stringify(state.aiTomorrowNotes || {})) {
          state.aiTomorrowNotes = Object.assign({}, remoteTomorrow);
          try {
            localStorage.setItem(AI_TOMORROW_NOTES_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      const remoteChecked = IS_FRIEND_APP
        ? remote.friend && remote.friend.checkedItems
        : remote.checkedItems;
      if (remoteChecked && typeof remoteChecked === "object") {
        const nextStr = JSON.stringify(remoteChecked);
        if (nextStr !== JSON.stringify(state.checkedItems || {})) {
          state.checkedItems = Object.assign({}, remoteChecked);
          try {
            localStorage.setItem(CHECKED_STORAGE_KEY, nextStr);
          } catch (e) {}
          hasChanged = true;
        }
      }

      if (hasChanged) render({ preserveScroll: true, skipDateScroll: true });
    }
    cloudStatus.state = "synced";
    cloudStatus.lastSyncedAt = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    cloudStatus.message = remote ? "已从云端同步最新数据" : "云端为空，已连接就绪";
    updateCloudIndicator();
    if (!silent) showToast("☁️ 已同步云端最新数据");
    return true;
  } catch (e) {
    cloudStatus.state = "error";
    cloudStatus.message = `拉取失败（离线或权限不足）：${e.message}`;
    updateCloudIndicator();
    if (!silent) showToast("⚠️ 云端拉取失败：" + e.message);
    return false;
  }
}

async function pushAllLocalToCloud() {
  const base = getCloudBaseUrl();
  if (!base) return void showToast("请先填写并保存 Firebase Database URL");
  cloudStatus.state = "syncing";
  cloudStatus.message = "正在上传全部本地数据...";
  updateCloudIndicator();
  const tasks = [
    ["timelines", state.aiTimelines || {}],
    [CLOUD_PATHS.privateTimelines, state.privateTimelines || {}],
    ["driftIce", state.aiDriftIce || null],
    ["trafficAi", state.aiTransitAdvice && !state.aiTransitAdvice.error ? state.aiTransitAdvice : null],
    [CLOUD_PATHS.aiNotes, state.aiDailyNotes || {}],
    [CLOUD_PATHS.aiTomorrow, state.aiTomorrowNotes || {}],
    [CLOUD_PATHS.checkedItems, state.checkedItems || {}],
    ["updatedAt", Date.now()],
  ];
  try {
    await Promise.all(
      tasks.map(async ([sub, val]) => {
        const res = await fetch(`${base}/${sub}.json`, {
          method: val === null ? "DELETE" : "PUT",
          headers: val === null ? undefined : { "Content-Type": "application/json" },
          body: val === null ? undefined : JSON.stringify(val),
        });
        if (!res.ok) throw new Error(`${sub}: HTTP ${res.status}`);
      })
    );
    cloudStatus.state = "synced";
    cloudStatus.lastSyncedAt = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    cloudStatus.message = "已强制上传全部本地修改";
    showToast("⬆️ 已上传本地数据到云端");
  } catch (e) {
    cloudStatus.state = "error";
    cloudStatus.message = `上传失败：${e.message}`;
    showToast("⚠️ 上传失败：" + e.message);
  } finally {
    updateCloudIndicator();
  }
}

function openCloudSyncModal() {
  const modal = document.getElementById("cloud-sync-modal");
  if (!modal) return;
  const urlInp = document.getElementById("input-fb-url");
  const roomInp = document.getElementById("input-fb-room");
  if (urlInp) urlInp.value = cloudConfig.databaseURL || "";
  if (roomInp) roomInp.value = cloudConfig.roomId || "hokkaido-2027";
  updateCloudIndicator();
  modal.classList.remove("hidden");
  if (window.lucide) lucide.createIcons();
}

function closeCloudSyncModal() {
  const modal = document.getElementById("cloud-sync-modal");
  if (modal) modal.classList.add("hidden");
}

async function saveAndTestCloudSync() {
  const url = (document.getElementById("input-fb-url")?.value || "").trim().replace(/\/+$/, "");
  const room = (document.getElementById("input-fb-room")?.value || "").trim() || "hokkaido-2027";
  if (!url || !url.startsWith("https://")) {
    return void showToast("请输入有效的 https:// Firebase Database URL");
  }
  cloudConfig = { databaseURL: url, roomId: room };
  try {
    localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(cloudConfig));
  } catch (e) {}
  if (await pullAllFromCloud(false)) closeCloudSyncModal();
}

function disconnectCloudSync() {
  cloudConfig = { databaseURL: "", roomId: "hokkaido-2027" };
  try {
    localStorage.removeItem(CLOUD_CONFIG_KEY);
  } catch (e) {}
  cloudStatus = {
    state: "unconfigured",
    lastSyncedAt: null,
    message: "已断开云端连接（当前仅保存在本地浏览器）",
  };
  const urlInp = document.getElementById("input-fb-url");
  if (urlInp) urlInp.value = "";
  updateCloudIndicator();
  showToast("已断开云端连接");
}

try {
  const savedTl = localStorage.getItem(AI_TIMELINES_KEY);
  if (savedTl) {
    const p = JSON.parse(savedTl);
    if (p && typeof p === "object") state.aiTimelines = p;
  }
  const savedAlt = localStorage.getItem(ALT_CHOICES_KEY);
  if (savedAlt) {
    const p = JSON.parse(savedAlt);
    if (p && typeof p === "object") state.altChoices = p;
  }
  const savedPrivTl = localStorage.getItem(PRIVATE_TIMELINES_KEY);
  if (savedPrivTl) {
    const p = JSON.parse(savedPrivTl);
    if (p && typeof p === "object") state.privateTimelines = p;
  }
  const savedDaily = localStorage.getItem(AI_DAILY_NOTES_KEY);
  if (savedDaily) {
    const p = JSON.parse(savedDaily);
    if (p && typeof p === "object") state.aiDailyNotes = p;
  }
  const savedTmr = localStorage.getItem(AI_TOMORROW_NOTES_KEY);
  if (savedTmr) {
    const p = JSON.parse(savedTmr);
    if (p && typeof p === "object") state.aiTomorrowNotes = p;
  }
  const savedIce = localStorage.getItem(DRIFT_ICE_CACHE_KEY);
  if (savedIce) {
    const parsedIce = JSON.parse(savedIce);
    if (parsedIce && typeof parsedIce === "object") state.aiDriftIce = parsedIce;
  }
  if (!IS_FRIEND_APP) {
    const savedAuth = localStorage.getItem(AUTH_STORAGE_KEY);
    if (savedAuth) {
      const parsedAuth = JSON.parse(savedAuth);
      if (parsedAuth && parsedAuth.username && parsedAuth.secrets) {
        state.unlockedAuth = parsedAuth;
      }
    }
  }
  const savedChecked = localStorage.getItem(CHECKED_STORAGE_KEY);
  if (savedChecked) state.checkedItems = JSON.parse(savedChecked);
  const savedKey = localStorage.getItem("jp2027_gemini_key");
  if (savedKey) state.geminiApiKey = savedKey;
  const savedModel = localStorage.getItem("jp2027_gemini_model");
  const migratedHelium = localStorage.getItem(MODEL_MIGRATED_KEY);
  if (!migratedHelium) {
    state.geminiModel = DEFAULT_GEMINI_MODEL;
    localStorage.setItem("jp2027_gemini_model", DEFAULT_GEMINI_MODEL);
    localStorage.setItem(MODEL_MIGRATED_KEY, "1");
  } else if (savedModel && VALID_GEMINI_MODELS.includes(savedModel)) {
    state.geminiModel = savedModel;
  } else {
    state.geminiModel = DEFAULT_GEMINI_MODEL;
    if (savedModel) localStorage.setItem("jp2027_gemini_model", DEFAULT_GEMINI_MODEL);
  }
} catch (e) {}

function inferItemScope(dayObj, item) {
  if (!dayObj || !dayObj.friend) return APP_PROFILE;
  if (!dayObj.isBridgeDay) return "shared";
  if (item && (item.scope === "shared" || item.scope === "owner" || item.scope === "friend")) {
    return item.scope;
  }
  const cutoff = dayObj.sharedCutoffTime || "12:00";
  const hhmm = extractTimeHHMM(item && item.time, "12:00");
  if (dayObj.date === "2027-02-11") {
    return hhmm >= cutoff ? "shared" : APP_PROFILE;
  }
  if (dayObj.date === "2027-02-24") {
    return hhmm < cutoff ? "shared" : APP_PROFILE;
  }
  return "shared";
}

function applyAltChoicesToTimeline(dateStr, rawList) {
  if (!Array.isArray(rawList) || !rawList.some((it) => it && Array.isArray(it.alternatives) && it.alternatives.length >= 2)) {
    return rawList;
  }
  const cloned = rawList.map((it) => (it ? Object.assign({}, it) : it));
  for (let i = 0; i < cloned.length; i++) {
    const it = cloned[i];
    if (!it || !Array.isArray(it.alternatives) || it.alternatives.length < 2) continue;
    const key = `${dateStr}_${i}`;
    const saved = Number(state.altChoices && state.altChoices[key]);
    const activeIdx = Number.isInteger(saved) && saved >= 0 && saved < it.alternatives.length ? saved : 0;
    const opt = it.alternatives[activeIdx];
    if (!opt || typeof opt !== "object") continue;
    const copyFields = [
      "title",
      "detail",
      "mapsQuery",
      "mapsLocations",
      "lat",
      "lng",
      "transitFromPrev",
      "transitOrigin",
      "aiMealDetail",
      "walkFoodGuide",
      "bookingUrl",
      "bookingLabel",
      "cashOnly",
      "transitPay",
      "tag",
      "riskLevel",
      "riskNote",
      "noAiMeal",
    ];
    const prevHasAlt = i > 0 && cloned[i - 1] && Array.isArray(cloned[i - 1].alternatives) && cloned[i - 1].alternatives.length >= 2;
    const prevAltIdx = prevHasAlt ? (cloned[i - 1]._activeAltIdx || 0) : -1;
    for (const f of copyFields) {
      if (opt[f] !== undefined) it[f] = opt[f];
    }
    if (prevHasAlt && Array.isArray(opt.transitByPrevAlt) && opt.transitByPrevAlt[prevAltIdx]) {
      const pair = opt.transitByPrevAlt[prevAltIdx];
      if (pair.transitFromPrev !== undefined) it.transitFromPrev = pair.transitFromPrev;
      if (pair.transitOrigin !== undefined) it.transitOrigin = pair.transitOrigin;
    }
    it._activeAltIdx = activeIdx;
    if (i + 1 < cloned.length && cloned[i + 1]) {
      if (opt.nextTransitFromPrev !== undefined) {
        cloned[i + 1].transitFromPrev = opt.nextTransitFromPrev;
      }
      if (opt.nextTransitOrigin !== undefined) {
        cloned[i + 1].transitOrigin = opt.nextTransitOrigin;
      }
    }
  }
  return cloned;
}

function selectTimelineAlternative(dateStr, itemIdx, altIdx) {
  const key = `${dateStr}_${itemIdx}`;
  if (!state.altChoices || typeof state.altChoices !== "object") state.altChoices = {};
  state.altChoices[key] = Number(altIdx) || 0;
  try {
    localStorage.setItem(ALT_CHOICES_KEY, JSON.stringify(state.altChoices));
  } catch (e) {}
  pushToCloud(`altChoices/${key}`, state.altChoices[key]);
  render();
}
window.selectTimelineAlternative = selectTimelineAlternative;

function getEffectiveTimelineInfo(dateStr) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return { timeline: [], isCustomized: false, summary: "", updatedAt: "" };
  const presetTl = Array.isArray(dayObj.timeline) ? dayObj.timeline : [];

  if (dayObj.friend && !dayObj.isBridgeDay) {
    const sharedOv = state.aiTimelines[dateStr];
    if (sharedOv && Array.isArray(sharedOv.timeline)) {
      return {
        timeline: applyAltChoicesToTimeline(dateStr, sharedOv.timeline),
        isCustomized: true,
        summary: sharedOv.summary || "",
        updatedAt: sharedOv.updatedAt || "",
      };
    }
    return { timeline: applyAltChoicesToTimeline(dateStr, presetTl), isCustomized: false, summary: "", updatedAt: "" };
  }

  if (!dayObj.friend) {
    const privOv = state.privateTimelines[dateStr] || (!IS_FRIEND_APP ? state.aiTimelines[dateStr] : null);
    if (privOv && Array.isArray(privOv.timeline)) {
      return {
        timeline: applyAltChoicesToTimeline(dateStr, privOv.timeline),
        isCustomized: true,
        summary: privOv.summary || "",
        updatedAt: privOv.updatedAt || "",
      };
    }
    return { timeline: applyAltChoicesToTimeline(dateStr, presetTl), isCustomized: false, summary: "", updatedAt: "" };
  }

  // Bridge day (02/11 or 02/24): compose personal segment + shared segment
  const presetShared = presetTl.filter((it) => inferItemScope(dayObj, it) === "shared");
  const presetPrivate = presetTl.filter((it) => inferItemScope(dayObj, it) === APP_PROFILE);
  const sharedOv = state.aiTimelines[dateStr];
  const privOv = state.privateTimelines[dateStr];
  const sharedList = sharedOv && Array.isArray(sharedOv.timeline) ? sharedOv.timeline : presetShared;
  const privateList = privOv && Array.isArray(privOv.timeline) ? privOv.timeline : presetPrivate;
  const combined = dayObj.date === "2027-02-11" ? [...privateList, ...sharedList] : [...sharedList, ...privateList];
  const summaries = [privOv && privOv.summary, sharedOv && sharedOv.summary].filter(Boolean);
  return {
    timeline: applyAltChoicesToTimeline(dateStr, combined),
    isCustomized: Boolean(sharedOv || privOv),
    summary: summaries.join("；"),
    updatedAt: (privOv && privOv.updatedAt) || (sharedOv && sharedOv.updatedAt) || "",
  };
}

function saveTimelineOverride(dateStr, newTimeline, summary, updatedAt, opts = {}) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return;
  const timeStamp = updatedAt || formatDateTimeStamp();

  if (dayObj.friend && !dayObj.isBridgeDay) {
    const tagged = newTimeline.map((it) => Object.assign({}, it, { scope: "shared" }));
    state.aiTimelines[dateStr] = { summary, timeline: tagged, updatedAt: timeStamp };
    try {
      localStorage.setItem(AI_TIMELINES_KEY, JSON.stringify(state.aiTimelines));
    } catch (e) {}
    pushToCloud(`timelines/${dateStr}`, state.aiTimelines[dateStr]);
    return;
  }

  if (!dayObj.friend) {
    const tagged = newTimeline.map((it) => Object.assign({}, it, { scope: APP_PROFILE }));
    state.privateTimelines[dateStr] = { summary, timeline: tagged, updatedAt: timeStamp };
    try {
      localStorage.setItem(PRIVATE_TIMELINES_KEY, JSON.stringify(state.privateTimelines));
    } catch (e) {}
    pushToCloud(`${CLOUD_PATHS.privateTimelines}/${dateStr}`, state.privateTimelines[dateStr]);
    return;
  }

  // Bridge day: split by scope so ONLY shared segment syncs to timelines/{date}
  const presetTl = Array.isArray(dayObj.timeline) ? dayObj.timeline : [];
  const curShared =
    (state.aiTimelines[dateStr] && state.aiTimelines[dateStr].timeline) ||
    presetTl.filter((it) => inferItemScope(dayObj, it) === "shared");
  const curPrivate =
    (state.privateTimelines[dateStr] && state.privateTimelines[dateStr].timeline) ||
    presetTl.filter((it) => inferItemScope(dayObj, it) === APP_PROFILE);

  const nextShared = [];
  const nextPrivate = [];
  newTimeline.forEach((it) => {
    const sc = inferItemScope(dayObj, it);
    const copy = Object.assign({}, it, { scope: sc });
    if (sc === "shared") nextShared.push(copy);
    else nextPrivate.push(copy);
  });

  if (nextShared.length > 0 && (opts.forceShared || JSON.stringify(nextShared) !== JSON.stringify(curShared))) {
    state.aiTimelines[dateStr] = { summary, timeline: nextShared, updatedAt: timeStamp };
    try {
      localStorage.setItem(AI_TIMELINES_KEY, JSON.stringify(state.aiTimelines));
    } catch (e) {}
    pushToCloud(`timelines/${dateStr}`, state.aiTimelines[dateStr]);
  }
  if (nextPrivate.length > 0 && (opts.forcePrivate || JSON.stringify(nextPrivate) !== JSON.stringify(curPrivate))) {
    state.privateTimelines[dateStr] = { summary, timeline: nextPrivate, updatedAt: timeStamp };
    try {
      localStorage.setItem(PRIVATE_TIMELINES_KEY, JSON.stringify(state.privateTimelines));
    } catch (e) {}
    pushToCloud(`${CLOUD_PATHS.privateTimelines}/${dateStr}`, state.privateTimelines[dateStr]);
  }
}

function saveChecked() {
  try {
    localStorage.setItem(CHECKED_STORAGE_KEY, JSON.stringify(state.checkedItems));
  } catch (e) {}
  pushToCloud(CLOUD_PATHS.checkedItems, state.checkedItems);
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast(`已复制: ${text}`))
      .catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
    showToast(`已复制: ${text}`);
  } catch (e) {
    showToast("复制失败，请手动长按");
  }
  document.body.removeChild(ta);
}

function weatherCodeToText(code) {
  return code === 0
    ? { text: "晴朗", icon: "☀️" }
    : code <= 3
    ? { text: "多云/阴", icon: "⛅" }
    : code <= 48
    ? { text: "雾/冻雾", icon: "🌫️" }
    : code <= 67
    ? { text: "雨/冻雨", icon: "🌧️" }
    : code <= 77
    ? { text: "降雪", icon: "❄️" }
    : code <= 86
    ? { text: "阵雪/暴雪", icon: "🌨️" }
    : { text: "强风雷暴", icon: "⛈️" };
}

function daysDiffFromToday(targetDateStr) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(targetDateStr + "T00:00:00");
  return Math.round((target - today) / 86400000);
}

async function getWeatherForCityDate(cityKey, dateStr) {
  const cacheKey = `${cityKey}_${dateStr}`;
  if (state.weatherCache[cacheKey]) return state.weatherCache[cacheKey];
  const city = CITIES[cityKey] || CITIES.Tokyo;
  const diff = daysDiffFromToday(dateStr);
  if (diff >= -2 && diff <= 15) {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,wind_speed_10m_max&timezone=Asia%2FTokyo`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const idx = data.daily.time.indexOf(dateStr);
        if (idx !== -1) {
          const wc = weatherCodeToText(data.daily.weather_code[idx]);
          const result = {
            source: "live",
            max: Math.round(data.daily.temperature_2m_max[idx]),
            min: Math.round(data.daily.temperature_2m_min[idx]),
            snow: data.daily.snowfall_sum[idx] ?? 0,
            wind: Math.round(data.daily.wind_speed_10m_max[idx] ?? 0),
            desc: wc.text,
            icon: wc.icon,
          };
          state.weatherCache[cacheKey] = result;
          return result;
        }
      }
    } catch (e) {}
  }
  const avg = city.febAvg;
  const result = {
    source: "climate",
    max: avg.max,
    min: avg.min,
    snow: avg.snow,
    wind: avg.wind,
    desc: avg.desc,
    icon: avg.snow > 30 ? "❄️" : avg.max <= 2 ? "🌤️" : "☀️",
  };
  state.weatherCache[cacheKey] = result;
  return result;
}

async function fetchLiveCorridorWeather() {
  const btn = document.getElementById("btn-refresh-transit");
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="animate-spin inline-block">⏳</span> 刷新中...';
  }
  const allCorridors = Array.isArray(activePresets.corridors) && activePresets.corridors.length ? activePresets.corridors : CORRIDORS;
  for (const c of allCorridors) {
    const city = CITIES[c.cityKey] || CITIES.Sapporo;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,weather_code,wind_speed_10m,snowfall&daily=temperature_2m_max,temperature_2m_min,snowfall_sum,wind_speed_10m_max&timezone=Asia%2FTokyo&forecast_days=2`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const cur = data.current || {};
        const winds = data.daily?.wind_speed_10m_max || [cur.wind_speed_10m ?? 0];
        const snows = data.daily?.snowfall_sum || [cur.snowfall ?? 0];
        const mins = data.daily?.temperature_2m_min || [];
        const maxs = data.daily?.temperature_2m_max || [];
        const maxWind2d = Math.max(...winds.map((v) => Number(v) || 0));
        const sumSnow2d = snows.reduce((a, b) => a + (Number(b) || 0), 0);
        const minTemp2d = mins.length ? Math.round(Math.min(...mins)) : "--";
        const maxTemp2d = maxs.length ? Math.round(Math.max(...maxs)) : "--";
        const wc = weatherCodeToText(cur.weather_code ?? 0);
        let risk = "normal";
        if (maxWind2d >= 35 || sumSnow2d >= 20) risk = "high";
        else if (maxWind2d >= 22 || sumSnow2d >= 8) risk = "warn";
        state.transitWeather[c.id] = {
          temp: cur.temperature_2m ?? "--",
          min2d: minTemp2d,
          max2d: maxTemp2d,
          wind: Math.round(maxWind2d),
          snow: sumSnow2d.toFixed(1),
          desc: wc.text,
          icon: wc.icon,
          risk,
        };
      }
    } catch (e) {
      state.transitWeather[c.id] = {
        temp: "--",
        min2d: city.febAvg.min,
        max2d: city.febAvg.max,
        wind: city.febAvg.wind,
        snow: "--",
        desc: "网络受限(冬季基线)",
        icon: "❄️",
        risk: "warn",
      };
    }
  }
  state.transitUpdatedAt = formatDateTimeStamp();
  render({ preserveScroll: true, skipDateScroll: true });
}

function evaluateCancellationRisk(hotel, weather) {
  const isEastHokkaido = ["Abashiri", "Shiretoko", "Akan", "Kushiro"].includes(hotel.cityKey);
  const highWind = weather.wind >= 25;
  const heavySnow = weather.snow >= 10;
  let level = "keep";
  let headline = "建议保留预订 · 天气风险可控";
  let advice = `当前预报/气候显示 ${hotel.city} 最高 ${weather.max}°C / 最低 ${weather.min}°C，风速约 ${weather.wind} km/h，暂未触发极端暴雪封路阈值，可按原计划出行。`;
  if (hotel.warningNote) {
    level = "action";
    headline = "⚠️ 需主动调整/缩短天数！";
    advice = `${hotel.warningNote}。由于 ${hotel.city} 冬季风速常达 ${weather.wind} km/h（${weather.desc}），若前序破冰船/JR未因暴风雪延误，务必在 ${hotel.cancelDeadline} 前操作缩短多余房晚，避免产生违约金！`;
  } else if (isEastHokkaido && (highWind || heavySnow)) {
    level = "warn";
    headline = "⚡ 关注道东强风降雪 · 保留灵活退改";
    advice = `${hotel.city} 预报风速 ${weather.wind} km/h（${weather.desc}），可能影响流冰船出海或JR钏网线运行。建议在 ${hotel.cancelDeadline} 截止前48小时再复查一次16天精准预报。`;
  }
  return { level, headline, advice };
}

function updateAiKeyDot() {
  const dot = document.getElementById("ai-key-dot");
  if (dot) {
    if (state.geminiApiKey) dot.classList.remove("hidden");
    else dot.classList.add("hidden");
  }
}

function openAiSettingsModal(pendingFn) {
  state.pendingAiAction = typeof pendingFn === "function" ? pendingFn : null;
  const modal = document.getElementById("ai-settings-modal");
  const input = document.getElementById("input-gemini-key");
  const select = document.getElementById("select-gemini-model");
  if (input) input.value = state.geminiApiKey || "";
  if (select) select.value = state.geminiModel || DEFAULT_GEMINI_MODEL;
  if (modal) modal.classList.remove("hidden");
  if (window.lucide) lucide.createIcons();
}

function closeAiSettingsModal() {
  const modal = document.getElementById("ai-settings-modal");
  if (modal) modal.classList.add("hidden");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatAiText(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br/>");
}

function isTransientNetworkError(err) {
  const msg = String((err && err.message) || err || "");
  return /Load failed|Failed to fetch|NetworkError|network connection|AbortError|Load cancelled|The Internet connection appears/i.test(msg);
}

function isGeminiAuthOrQuotaError(err) {
  const msg = String((err && err.message) || err || "");
  return /API key not valid|API_KEY_INVALID|RESOURCE_EXHAUSTED|quota|rate limit|HTTP 401|HTTP 429/i.test(msg);
}

function buildGeminiRequestBody(promptText, useSearchGrounding, model, opts = {}) {
  const body = { contents: [{ parts: [{ text: promptText }] }] };
  if (useSearchGrounding) {
    body.tools = [{ google_search: {} }];
  }
  const thinkingLevel = opts.thinkingLevel;
  if (
    thinkingLevel &&
    !opts.omitThinkingConfig &&
    /^(gemini-helium|gemini-4-|gemini-3\.)/.test(model)
  ) {
    body.generationConfig = {
      thinkingConfig: { thinkingLevel },
    };
  }
  return body;
}

function extractGeminiErrorMessage(rawText, status) {
  try {
    const parsed = JSON.parse(rawText);
    const errObj = Array.isArray(parsed) ? parsed[0]?.error : parsed?.error;
    if (errObj && errObj.message) return errObj.message;
  } catch (e) {}
  return `HTTP ${status}`;
}

function mergeGeminiCandidate(candidate, acc) {
  if (!candidate) return;
  const parts = candidate.content?.parts || [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p && !p.thought && typeof p.text === "string") {
      acc.textParts.push(p.text);
    }
  }
  const chunks = candidate.groundingMetadata?.groundingChunks || [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    if (c && c.web && c.web.uri && !acc.sourceMap.has(c.web.uri)) {
      acc.sourceMap.set(c.web.uri, {
        title: c.web.title || c.web.uri,
        uri: c.web.uri,
      });
    }
  }
}

async function fetchGeminiStream(model, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(state.geminiApiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(extractGeminiErrorMessage(errText, res.status));
  }
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new Error("__STREAM_UNSUPPORTED__");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const acc = { textParts: [], sourceMap: new Map() };
  let buffer = "";

  const processLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let obj;
    try {
      obj = JSON.parse(payload);
    } catch (e) {
      return;
    }
    if (obj?.error?.message) throw new Error(obj.error.message);
    mergeGeminiCandidate(obj?.candidates?.[0], acc);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (let i = 0; i < lines.length; i++) processLine(lines[i]);
  }
  buffer += decoder.decode();
  if (buffer) {
    const restLines = buffer.split(/\r?\n/);
    for (let i = 0; i < restLines.length; i++) processLine(restLines[i]);
  }
  return {
    text: acc.textParts.join("").trim(),
    sources: Array.from(acc.sourceMap.values()),
  };
}

async function fetchGeminiStandard(model, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(state.geminiApiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(extractGeminiErrorMessage(rawText, res.status));
  }
  const data = JSON.parse(rawText);
  const acc = { textParts: [], sourceMap: new Map() };
  mergeGeminiCandidate(data?.candidates?.[0], acc);
  return {
    text: acc.textParts.join("\n").trim(),
    sources: Array.from(acc.sourceMap.values()),
  };
}

async function callGeminiApi(promptText, useSearchGrounding = true, opts = {}) {
  const model = state.geminiModel || DEFAULT_GEMINI_MODEL;
  const thinkingLevel = opts.thinkingLevel || "low";
  const body = buildGeminiRequestBody(promptText, useSearchGrounding, model, {
    thinkingLevel,
    omitThinkingConfig: opts.omitThinkingConfig,
  });

  const runWithTransportFallback = async (reqBody) => {
    try {
      const streamed = await fetchGeminiStream(model, reqBody);
      if (streamed.text) return streamed;
      return await fetchGeminiStandard(model, reqBody);
    } catch (err) {
      const msg = String((err && err.message) || err || "");
      if (msg === "__STREAM_UNSUPPORTED__" || isTransientNetworkError(err)) {
        if (msg !== "__STREAM_UNSUPPORTED__") {
          await new Promise((r) => setTimeout(r, 600));
        }
        return await fetchGeminiStandard(model, reqBody);
      }
      throw err;
    }
  };

  try {
    return await runWithTransportFallback(body);
  } catch (err) {
    const msg = String((err && err.message) || err || "");
    if (!opts.omitThinkingConfig && /thinkingConfig|thinkingLevel|thinking_level/i.test(msg)) {
      const retryBody = buildGeminiRequestBody(promptText, useSearchGrounding, model, {
        omitThinkingConfig: true,
      });
      return await runWithTransportFallback(retryBody);
    }
    throw err;
  }
}

async function runAiDeadlineAdvice(deadlineDate) {
  if (IS_FRIEND_APP) return;
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiDeadlineAdvice(deadlineDate));
  const targets = HOTELS.filter((h) => h.cancelDeadline === deadlineDate);
  if (!targets.length) return;
  state.aiDeadlineLoading = true;
  refreshDeadlineAdvisorUi();
  try {
    const details = await Promise.all(
      targets.map(async (h) => {
        const w = await getWeatherForCityDate(h.cityKey, h.checkIn);
        const priceLabel = h.usd ? `$${h.usd} USD` : `$${h.cad} CAD`;
        return `酒店: ${h.name} (${h.city}) | 入住-退房: ${h.checkIn}~${h.checkOut} (${h.nights}晚) | 房型: ${h.roomType} | 价格: ${priceLabel} ${h.jpy ? "/ ¥" + h.jpy : ""} | 状态: ${h.status} | 最晚可退日: ${h.cancelDeadline} | 备注: ${h.note || "无"} | 天气数据(${w.source === "live" ? "Open-Meteo实时预报" : "2月历史气候参考"}): ${w.min}~${w.max}°C, ${w.desc}, 风速 ${w.wind} km/h, 降雪参考 ${w.snow} cm`;
      })
    );
    const prompt = `你是一位精通日本北海道冬季旅行的行程规划顾问。今天是酒店最晚免费退订截止日（${deadlineDate}），请根据以下酒店信息、用户备注以及Open-Meteo天气/气候数据，用中文给出简洁、可落地的决策建议（明确建议：保留原订 / 缩短房晚 / 退订改期，并说明原因）：\n\n${details.join("\n")}\n\n特别注意：如果涉及网走东横INN(2/23多订)或知床第一酒店(2/24多订)的缩短备注，或者网走破冰船/知床流冰漫步受强风停航或道东JR/封路影响的风险，请给出具体操作建议。控制在200字以内，重点加粗。`;
    let result;
    let usedSearch = true;
    try {
      result = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      usedSearch = false;
      result = await callGeminiApi(prompt, false);
    }
    state.aiDeadlineCache[deadlineDate] = {
      text: result.text,
      sources: result.sources || [],
      usedSearch,
      error: null,
      updatedAt: formatDateTimeStamp(),
    };
  } catch (err) {
    state.aiDeadlineCache[deadlineDate] = { text: null, error: err.message, updatedAt: null };
  } finally {
    state.aiDeadlineLoading = false;
    refreshDeadlineAdvisorUi();
  }
}

function parseAiCorridorStatuses(text) {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let cleanText = text;
  let routes = null;
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1].trim());
      routes = parsed.routes || parsed.corridors || parsed;
      cleanText = cleanText.replace(jsonMatch[0], "").trim();
    } catch (e) {}
  }
  return { cleanText, routes };
}

async function runAiTransitStatus() {
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiTransitStatus());
  state.aiTransitLoading = true;
  render({ preserveScroll: true, skipDateScroll: true });
  try {
    if (!state.transitUpdatedAt) await fetchLiveCorridorWeather();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const tmrStr = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
    const allCorridors = Array.isArray(activePresets.corridors) && activePresets.corridors.length ? activePresets.corridors : CORRIDORS;
    const routeSummary = allCorridors
      .map((c) => {
        const w = state.transitWeather[c.id];
        const wStr = w
          ? `今明气温${w.min2d}~${w.max2d}°C, 最高风${w.wind}km/h, 累计雪${w.snow}cm, Open-Meteo风险:${w.risk}`
          : "暂无实时气象";
        return `- [${c.id}] (${c.mode}) ${c.dateLabel} ${c.title} | 参考依据: ${c.refBasis} | ${wStr}`;
      })
      .join("\n");
    const routeJsonTemplate = allCorridors
      .map((c) => `"${c.id}":{"impact":"normal","reason":"..."}`)
      .join(",");
    const prompt = `JR北海道通常提前1-2天发布计划停运（計画運休）。请联网检索未来2天（${todayStr} 今天与 ${tmrStr} 明天）最新的：\n1) 「JR北海道 列車運行情報 (jrhokkaido.co.jp/webunkou)」\n2) 「北海道道路情報 (info-road.hdb.hkd.mlit.go.jp)」及阿寒巴士/道北巴士/斜里巴士停运或封路（通行止）消息\n3) **函馆机场 (HKD)、女满别机场 (MMB)、钏路机场 (KUH)** 三座机场（hokkaido-airports.com / AIR DO / ANA / JAL）的航班延误、欠航、跑道除雪与强风起降状况。\n（请高效合并为 2–3 次核心联网检索，优先核查 JR北海道运行情报、北海道道路通行止与三机场航班动态，切勿逐条重复搜索以免超时。）\n\n重点要求：**精准区分「部分停运/单航线受影响」是否影响用户的实际乘坐区间或羽田航线**！例如：某条JR线仅停运无关区间，或某机场仅札幌丘珠航线延误而羽田线正常，请标为 "other_section" 并写明具体情况。\n\n请输出：\n1) 一段简明中文总览与出行建议（240字以内，涵盖 JR/道路与三座机场概况，重点加粗）。\n2) 在最后附上一个严格合法的 JSON 代码块（\`\`\`json ... \`\`\`），针对全部 ${allCorridors.length} 项（含3座机场与各JR/巴士路段）给出：\n   - impact 只能是：\n     "normal"（本段/本机场起降正常，无停运或欠航）\n     "other_section"（仅其他区间/其他航线受影响，本段/羽田线不受影响）\n     "caution"（延误/风雪除雪警戒/部分受影响）\n     "affected"（本段停运/封路/航班欠航或大面积延误，直接影响行程）\n   - reason：极简中文说明（28字以内），明确具体受影响站名/国道/机场航班情况。\n\nJSON 格式模板：\n{"routes":{${routeJsonTemplate}}}\n\n用户实际涉及机场、路段与气象参考：\n${routeSummary}`;
    let result;
    let usedSearch = true;
    let fallbackNote = null;
    try {
      result = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      usedSearch = false;
      fallbackNote = isTransientNetworkError(searchErr)
        ? `Google Search 联网检索连接超时或中断 (${searchErr.message}，多为移动端/代理网络波动，稍后可点击上方按钮重试)，各机场与路段暂保持“仅气象推理（未联网）”状态。`
        : `Google Search 联网检索暂不可用 (${searchErr.message})，各机场与路段保持“仅气象推理（未联网）”状态。`;
      const fallbackPrompt = `当前无法联网搜索JR与机场官网，请仅根据以下 Open-Meteo 今明两日（${todayStr}~${tmrStr}）函馆/女满别/钏路三座机场与各实际乘坐路段的端点气象数据，分析未来2天的航班延误、停运/封路风险与备选建议（240字以内中文）：\n\n${routeSummary}`;
      result = await callGeminiApi(fallbackPrompt, false);
    }
    const parsed = usedSearch ? parseAiCorridorStatuses(result.text) : { cleanText: result.text, routes: null };
    state.aiTransitAdvice = {
      text: parsed.cleanText,
      routes: parsed.routes,
      sources: result.sources || [],
      usedSearch,
      fallbackNote,
      error: null,
      updatedAt: formatDateTimeStamp(),
    };
    try {
      localStorage.setItem(AI_TRANSIT_CACHE_KEY, JSON.stringify(state.aiTransitAdvice));
    } catch (e) {}
    pushToCloud("trafficAi", state.aiTransitAdvice);
  } catch (err) {
    state.aiTransitAdvice = {
      text: null,
      routes: null,
      sources: [],
      usedSearch: false,
      fallbackNote: null,
      error: err.message,
      updatedAt: null,
    };
  } finally {
    state.aiTransitLoading = false;
    render({ preserveScroll: true, skipDateScroll: true });
  }
}

function getHardCommitmentsForDay(dayObj) {
  const list = [];
  TICKETS.filter((t) => t.date === dayObj.date).forEach((t) => {
    list.push(`🎫 ${t.time} · ${t.title}${t.status === "已预付" ? " [已预付]" : ""}`);
  });
  const tl = getEffectiveTimelineInfo(dayObj.date).timeline;
  tl.forEach((item) => {
    if (!item.isHard) return;
    if (/寄存行李/.test(item.title)) return;
    if (!list.some((x) => x.includes(item.time) && /^\d{2}:\d{2}/.test(item.time))) {
      list.push(`🔒 ${item.time} · ${item.title}`);
    }
  });
  HOTELS.filter((h) => h.checkIn === dayObj.date && h.roomType && h.roomType.includes("早晚餐")).forEach((h) => {
    list.push(`🍽️ 18:00–19:30 前抵达用晚餐（${h.city}·${h.name.split(" (")[0]}，含早晚餐）`);
  });
  return list;
}

function renderRiskBadge(riskLevel) {
  if (riskLevel === "high") {
    return '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-600 text-white shadow-sm">⚠️ 高危·防摔</span>';
  }
  if (riskLevel === "medium") {
    return '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-300">⚡ 中危·防滑</span>';
  }
  return "";
}

function renderRiskNoteHtml(item) {
  if (!item || !item.riskLevel || !item.riskNote) return "";
  const isHigh = item.riskLevel === "high";
  const cls = isHigh
    ? "bg-rose-50 border-rose-200 text-rose-800"
    : "bg-orange-50 border-orange-200 text-orange-900";
  const icon = isHigh ? "⚠️ 高危提示：" : "⚡ 防滑提示：";
  return `<div class="mt-1 text-[11px] leading-snug px-2 py-1 rounded-lg border ${cls}"><span class="font-bold">${icon}</span>${escapeHtml(item.riskNote)}</div>`;
}

function openReplanModal() {
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const tl = getEffectiveTimelineInfo(dayObj.date).timeline;
  document.getElementById("replan-subtitle").textContent = `${dayObj.date} ${dayObj.weekday} · ${city.name}`;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  document.getElementById("replan-time").value = `${hh}:${mm}`;
  if (!state.replanSpotStates[dayObj.date]) {
    const init = {};
    tl.forEach((item, i) => {
      init[i] = "want";
    });
    state.replanSpotStates[dayObj.date] = init;
  }
  const hardList = getHardCommitmentsForDay(dayObj);
  const hardBox = document.getElementById("replan-hard-box");
  hardBox.innerHTML = hardList.length
    ? `
      <div class="text-[11px] font-bold text-rose-800">🔒 当日硬性安排（AI 将严格保护，确保不错过）</div>
      <ul class="space-y-1 text-[11px] text-rose-950 list-disc pl-4">
        ${hardList.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}
      </ul>
    `
    : '<div class="text-[11px] text-rose-800">🔒 今日暂无固定票务/含餐入住硬性约束，时间较灵活。</div>';
  renderReplanSpots(dayObj);
  document.getElementById("replan-result").innerHTML =
    state.replanResult && state.replanResult.date === dayObj.date
      ? renderReplanResultHtml(state.replanResult)
      : "";
  document.getElementById("replan-modal").classList.remove("hidden");
  if (window.lucide) lucide.createIcons();
  if (!document.getElementById("replan-location").value.trim()) locateForReplan();
}

function closeReplanModal() {
  const modal = document.getElementById("replan-modal");
  if (modal) modal.classList.add("hidden");
}

function locateForReplan() {
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const locInput = document.getElementById("replan-location");
  const hint = document.getElementById("replan-geo-hint");
  if (!navigator.geolocation) {
    locInput.value = `${city.name}市区`;
    hint.textContent = "浏览器不支持定位，已回退为当日城市，可手动修改。";
    return;
  }
  hint.textContent = "正在获取 GPS 定位与地名...";
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const { latitude, longitude } = pos.coords;
      try {
        const res = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`
        );
        if (res.ok) {
          const g = await res.json();
          const parts = [g.principalSubdivision, g.city, g.locality].filter(Boolean);
          locInput.value = parts.length ? parts.join(" ") : `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
          hint.textContent = "✅ 已通过 GPS 自动定位当前位置（可手动修改）。";
          return;
        }
      } catch (e) {}
      locInput.value = `${latitude.toFixed(4)}, ${longitude.toFixed(4)} (${city.name})`;
      hint.textContent = "已获取坐标，可补充具体车站或景点名称。";
    },
    () => {
      if (!locInput.value.trim()) locInput.value = `${city.name}市区`;
      hint.textContent = `定位未授权或超时，已默认填入「${city.name}市区」，请按需手动修改。`;
    },
    { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
  );
}

function setReplanSpotStatus(dateStr, idx, status) {
  if (!state.replanSpotStates[dateStr]) state.replanSpotStates[dateStr] = {};
  state.replanSpotStates[dateStr][idx] = status;
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (dayObj) renderReplanSpots(dayObj);
}

function renderReplanSpots(dayObj) {
  const container = document.getElementById("replan-spots-list");
  const states = state.replanSpotStates[dayObj.date] || {};
  const tl = getEffectiveTimelineInfo(dayObj.date).timeline;
  container.innerHTML = tl
    .map((item, i) => {
      const st = states[i] || "want";
      const btnCls = (val, activeColor) =>
        st === val
          ? `${activeColor} text-white font-bold shadow-sm`
          : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50";
      return `
        <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-2.5 py-2 border border-slate-200/80">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-[10px] font-bold text-[#1b365d]">${escapeHtml(item.time)}</span>
              ${renderRiskBadge(item.riskLevel)}
            </div>
            <div class="text-xs font-semibold text-slate-800 truncate">${escapeHtml(item.title)}</div>
          </div>
          <div class="flex gap-1 shrink-0">
            <button type="button" onclick="setReplanSpotStatus('${dayObj.date}', ${i}, 'done')" class="text-[10px] px-2 py-1 rounded-lg transition ${btnCls("done", "bg-emerald-600")}">已去</button>
            <button type="button" onclick="setReplanSpotStatus('${dayObj.date}', ${i}, 'want')" class="text-[10px] px-2 py-1 rounded-lg transition ${btnCls("want", "bg-[#1b365d]")}">想去</button>
            <button type="button" onclick="setReplanSpotStatus('${dayObj.date}', ${i}, 'skip')" class="text-[10px] px-2 py-1 rounded-lg transition ${btnCls("skip", "bg-slate-500")}">不去</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderReplanResultHtml(res) {
  if (!res) return "";
  if (res.error) {
    return `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">⚠️ AI 生成失败：${escapeHtml(res.error)}</div>`;
  }
  const preview = state.replanPreview;
  if (!preview || preview.date !== res.date || !Array.isArray(preview.timeline)) {
    return `
      <div class="p-3 rounded-xl bg-indigo-50/90 border border-indigo-200 text-xs text-slate-800 space-y-1.5">
        <div class="flex items-center justify-between text-[11px] font-bold text-indigo-900">
          <span>✨ AI 后续行程建议</span>
          <span class="font-normal text-indigo-500">${res.updatedAt || ""}</span>
        </div>
        <div class="leading-relaxed">${formatAiText(res.text)}</div>
      </div>
    `;
  }
  const dayObj = DAYS.find((d) => d.date === preview.date) || DAYS[0];
  const oldTl = getEffectiveTimelineInfo(preview.date).timeline;
  const spotStates = state.replanSpotStates[preview.date] || {};
  const syncNote = dayObj.friend
    ? dayObj.isBridgeDay
      ? "☁️ 确认替换后：共同行程段将自动同步给双方，个人航班/接驳段仅保存在各自页面"
      : "☁️ 确认替换后：共同行程将自动同步至双方网页"
    : "🔒 本日为个人行程，替换后仅保存在你自己的页面（不同步给对方）";

  return `
    <div class="space-y-3 pt-1">
      <div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1">
        <div class="flex items-center justify-between text-[11px] font-bold text-indigo-900">
          <span>✨ AI 调度思路 (${preview.updatedAt})</span>
        </div>
        <p class="leading-relaxed">${escapeHtml(preview.summary)}</p>
        <div class="text-[10px] text-indigo-700 font-medium">${syncNote}</div>
      </div>

      <div class="space-y-2.5">
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
          <div class="text-[11px] font-bold text-slate-600 mb-1.5">📋 旧行程（原定当日安排）</div>
          <div class="space-y-1">
            ${oldTl
              .map((item, i) => {
                const st = spotStates[i] || "want";
                const pill =
                  st === "done"
                    ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">已去</span>'
                    : st === "skip"
                    ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 line-through">不去</span>'
                    : '<span class="text-[9px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">想去</span>';
                return `
                  <div class="flex items-center justify-between gap-2 text-[11px] py-0.5 border-b border-slate-200/60 last:border-0">
                    <div class="truncate ${st === "skip" ? "line-through text-slate-400" : "text-slate-700"}">
                      <span class="font-semibold text-slate-500">${escapeHtml(item.time)}</span> ${escapeHtml(item.title)}
                    </div>
                    ${pill}
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div class="rounded-xl border-2 border-indigo-300 bg-white p-2.5 shadow-sm">
          <div class="text-[11px] font-bold text-indigo-900 mb-2">🆕 新行程（AI 两级时间轴 · 待确认）</div>
          <div class="space-y-1.5">
            ${preview.timeline
              .map(
                (item) => `
                  ${
                    item.transitFromPrev
                      ? `<div class="pl-3 py-0.5"><span class="inline-block text-[10px] text-slate-500 bg-slate-100 border border-slate-200 rounded-full px-2 py-0.5">${escapeHtml(item.transitFromPrev)}</span></div>`
                      : ""
                  }
                  <div class="p-2 rounded-lg bg-indigo-50/40 border border-indigo-100">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <span class="text-[11px] font-bold text-[#1b365d]">${escapeHtml(item.time)}</span>
                      ${renderTagBadge(item.tag, item.isHard)}
                      ${renderRiskBadge(item.riskLevel)}
                    </div>
                    <div class="text-xs font-bold text-slate-900 mt-0.5">${escapeHtml(item.title)}</div>
                    <p class="text-[11px] text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(item.detail)}</p>
                    ${renderRiskNoteHtml(item)}
                  </div>
                `
              )
              .join("")}
          </div>
        </div>
      </div>

      <div id="replan-followup-box" class="${state.replanFollowupOpen ? "" : "hidden"} p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
        <label class="block text-[11px] font-bold text-amber-900" for="replan-followup-input">💬 输入追问 / 修改要求</label>
        <input id="replan-followup-input" type="text" placeholder="例如：把晚饭改到19点、删掉某景点、改坐下一班巴士…" class="w-full text-xs bg-white border border-amber-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500" />
        <button type="button" onclick="runAiReplan(true)" class="w-full text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white py-2 px-3 rounded-xl transition">
          🔄 按追问重新生成
        </button>
      </div>

      <div class="grid grid-cols-3 gap-1.5 pt-1">
        <button type="button" onclick="applyAiReplan()" class="text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-2 rounded-xl transition shadow-sm">
          ✅ 替换主时间轴
        </button>
        <button type="button" onclick="toggleReplanFollowup()" class="text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 py-2.5 px-2 rounded-xl transition">
          💬 追问/重生成
        </button>
        <button type="button" onclick="cancelAiReplan()" class="text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 px-2 rounded-xl transition">
          ✕ 取消更改
        </button>
      </div>
    </div>
  `;
}

function applyAiReplan() {
  if (!state.replanPreview) return;
  const p = state.replanPreview;
  saveTimelineOverride(p.date, p.timeline, p.summary, p.updatedAt);
  state.replanPreview = null;
  state.replanFollowupOpen = false;
  closeReplanModal();
  showToast("✅ 已替换为主时间轴");
  render();
}

function toggleReplanFollowup() {
  state.replanFollowupOpen = !state.replanFollowupOpen;
  const box = document.getElementById("replan-followup-box");
  if (box) {
    box.classList.toggle("hidden", !state.replanFollowupOpen);
    if (state.replanFollowupOpen) {
      const inp = document.getElementById("replan-followup-input");
      if (inp) inp.focus();
    }
  }
}

function cancelAiReplan() {
  state.replanPreview = null;
  state.replanFollowupOpen = false;
  closeReplanModal();
  showToast("已取消更改，保留原定行程");
}

async function runAiReplan(isFollowup = false) {
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiReplan(isFollowup));
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const curTime = document.getElementById("replan-time").value || "12:00";
  const curLoc = document.getElementById("replan-location").value.trim() || `${city.name}市区`;
  const extraSpots = document.getElementById("replan-extra-spots").value.trim();
  const followupText = (isFollowup && document.getElementById("replan-followup-input")?.value.trim()) || "";
  const states = state.replanSpotStates[dayObj.date] || {};
  const oldTl = getEffectiveTimelineInfo(dayObj.date).timeline;
  const doneList = [];
  const wantList = [];
  const skipList = [];
  oldTl.forEach((item, i) => {
    const st = states[i] || "want";
    const label = `${item.time} ${item.title}${item.riskLevel ? " [" + item.riskLevel + "风险]" : ""}`;
    if (st === "done") doneList.push(label);
    else if (st === "skip") skipList.push(label);
    else wantList.push(label);
  });
  const hardList = getHardCommitmentsForDay(dayObj);
  const weather = await getWeatherForCityDate(dayObj.cityKey, dayObj.date);
  const btn = document.getElementById("btn-run-replan");
  const resBox = document.getElementById("replan-result");
  btn.disabled = true;
  btn.innerHTML = "<span>⏳ Gemini 正在计算步行/冬季交通耗时并生成对比...</span>";
  try {
    let prevContext = "";
    if (isFollowup && state.replanPreview && followupText) {
      prevContext = `\n- 【上一版 AI 方案】：${JSON.stringify(state.replanPreview.timeline)}\n- 【用户追问修改要求】：${followupText}（请严格按用户追问调整上一版方案！）`;
    }
    const riskInstruction = dayObj.friend || IS_FRIEND_APP
      ? `\n- 【中高危活动风险标注要求（轻度血友病同行安全参考）】：仅对真正存在明显冬季滑倒/摔伤/硬物磕碰/涉冰水/偏远雪地徒步/陡雪坡/结冰台阶/湿滑甲板风险的节点填写 "riskLevel"（"high" 高危 或 "medium" 中危）及简短 "riskNote"（25字内防滑防撞提示）；普通室内、用餐、平路逛街、乘电车/JR/大巴等低危节点必须将 "riskLevel" 与 "riskNote" 留空 ""，严禁降低阈值滥标！`
      : `\n- 【风险字段】：如无明显高滑倒/结冰陡坡风险，"riskLevel" 与 "riskNote" 留空 ""。`;
    const prompt = `你是一位经验丰富的日本北海道冬季旅行实时调度专家。请根据我此刻的真实时间与位置，重新规划【今天剩余时间】的后续行程：\n- 日期与城市：${dayObj.date} (${dayObj.weekday}) · ${city.name}\n- 当前时间：${curTime}\n- 当前位置：${curLoc}\n- 当地天气：${weather.min}~${weather.max}°C，${weather.desc}，风速 ${weather.wind} km/h\n- 已去过的景点：${doneList.length ? doneList.join("、") : "无"}\n- 仍想去的原计划项目：${wantList.length ? wantList.join("、") : "无"}\n- 决定不去的项目：${skipList.length ? skipList.join("、") : "无"}\n- 临时追加想去：${extraSpots || "无"}\n- 【当日硬性安排（必须严格遵守，绝不能错过）】：\n${hardList.length ? hardList.map((h) => "  * " + h).join("\n") : "  * 无固定票务硬性时间"}${riskInstruction}${prevContext}\n\n请务必只返回一个合法的 JSON 代码块（\`\`\`json ... \`\`\`），采用“两级时间轴”结构：一级为景点/活动/重要跨城交通主节点，二级为到达该节点前的城内短途交通连接。格式如下：\n{\n  "summary": "1-2句简明调度说明（如舍弃了什么以保住硬性安排、或如何响应追问）",\n  "timeline": [\n    {\n      "time": "14:15",\n      "transitFromPrev": "🚋 函馆市电 2/5 路 · 约 15 分钟",\n      "title": "项目名称",\n      "type": "spot",\n      "tag": "现场购票",\n      "detail": "简短一句话简介与冬季注意提示",\n      "mapsQuery": "主要地点的 Google Maps 官方日文名",\n      "mapsLocations": [{"label": "出发：JR函館駅", "query": "JR函館駅"}, {"label": "到达：JR洞爺駅", "query": "JR洞爺駅"}],\n      "isHard": false,\n      "riskLevel": "",\n      "riskNote": ""\n    }\n  ]\n}\n注意：type 只能为 "transit" | "flight" | "spot" | "food" | "hotel" | "friend"；tag 可选 "已预付" | "已预约" | "需预约" | "现场购票" | "免门票" | "硬性节点" | ""；riskLevel 只能为 "high" | "medium" | ""（低危务必留空 ""）；transitFromPrev 若为第一条或无需城内换乘可留空 ""；所有硬性安排 isHard 设为 true；若为火车/巴士/缆车或多景点节点请在 mapsLocations 返回 2–3 个官方日文地点按钮（否则留 1 个或省略，仅用 mapsQuery）；从 ${curTime} 之后开始按时间先后排列！`;
    let result;
    try {
      result = await callGeminiApi(prompt, true, { thinkingLevel: "medium" });
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      result = await callGeminiApi(prompt, false, { thinkingLevel: "medium" });
    }
    const jsonMatch = result.text.match(/```json\s*([\s\S]*?)```/i) || result.text.match(/(\{[\s\S]*"timeline"[\s\S]*\})/);
    const nowTime = formatDateTimeStamp();
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[1]);
      if (parsed && Array.isArray(parsed.timeline) && parsed.timeline.length > 0) {
        const normalizedTimeline = parsed.timeline.map((it) => {
          const rl = it.riskLevel === "high" || it.riskLevel === "medium" ? it.riskLevel : "";
          const base = {
            time: it.time || "后续",
            transitFromPrev: it.transitFromPrev || it.transit || "",
            title: it.title || "行程安排",
            mapsQuery: it.mapsQuery || "",
            mapsLocations: Array.isArray(it.mapsLocations)
              ? it.mapsLocations.filter((l) => l && l.query).slice(0, 3)
              : null,
            type: ["transit", "flight", "spot", "food", "hotel", "friend"].includes(it.type) ? it.type : "spot",
            tag: it.tag || "",
            detail: it.detail || "",
            isHard: !!it.isHard,
            riskLevel: rl,
            riskNote: rl ? String(it.riskNote || "").trim() : "",
          };
          base.scope = inferItemScope(dayObj, base);
          return base;
        });
        state.replanPreview = {
          date: dayObj.date,
          summary: parsed.summary || "已根据当前位置与时间重新规划后续行程",
          timeline: normalizedTimeline,
          updatedAt: nowTime,
        };
        state.replanResult = {
          date: dayObj.date,
          text: state.replanPreview.summary,
          error: null,
          updatedAt: nowTime,
        };
        resBox.innerHTML = renderReplanResultHtml(state.replanResult);
        return;
      }
    }
    state.replanPreview = null;
    state.replanResult = { date: dayObj.date, text: result.text, error: null, updatedAt: nowTime };
    resBox.innerHTML = renderReplanResultHtml(state.replanResult);
  } catch (err) {
    state.replanResult = { date: dayObj.date, text: null, error: err.message, updatedAt: null };
    resBox.innerHTML = renderReplanResultHtml(state.replanResult);
  } finally {
    btn.disabled = false;
    btn.innerHTML = "<span>✨ 生成后续行程调整方案</span>";
  }
}

const DRIFT_ICE_DATES = ["2027-02-21", "2027-02-22", "2027-02-23", "2027-02-24"];
const DRIFT_ICE_BOOKINGS = {
  "2027-02-21": "阿寒湖 → 网走（钏路知床号）· 观察网走流冰接岸趋势",
  "2027-02-22": "15:30 网走破冰船极光号（已预付）",
  "2027-02-23": "网走 → 知床（流冰物语号）· 下午知床自然中心徒步",
  "2027-02-24": IS_FRIEND_APP
    ? "08:30 知床流冰漫步（已预付）· 12:20 机场巴士赴女满别飞羽田"
    : "08:30 知床流冰漫步（已预付）· 下午前往钏路",
};

function windDegToCompass(deg) {
  if (deg == null || Number.isNaN(Number(deg))) return { label: "未知", short: "-" };
  const dirs = [
    { label: "北风", short: "N" },
    { label: "东北风", short: "NE" },
    { label: "东风", short: "E" },
    { label: "东南风", short: "SE" },
    { label: "南风", short: "S" },
    { label: "西南风", short: "SW" },
    { label: "西风", short: "W" },
    { label: "西北风", short: "NW" },
  ];
  return dirs[Math.round((((Number(deg) % 360) + 360) % 360) / 45) % 8];
}

function assessDriftIceWind(windSpeed, windDeg) {
  const w = Number(windSpeed || 0);
  const deg = ((Number(windDeg || 0) % 360) + 360) % 360;
  if (w >= 35) {
    return {
      level: "danger",
      badge: "🔴 强风停航风险",
      cls: "bg-rose-100 text-rose-800 border-rose-200",
      summary: `风速 ${w} km/h (≥35)，破冰船与流冰漫步存在停航/取消风险`,
    };
  }
  if (deg >= 315 || deg <= 112.5) {
    return {
      level: "good",
      badge: "🟢 利好接岸风",
      cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
      summary: "偏北/东北/东风利于将鄂霍次克海流冰推向沿岸",
    };
  }
  if (deg >= 135 && deg <= 247.5) {
    return {
      level: "caution",
      badge: "🟡 离岸风注意",
      cls: "bg-amber-100 text-amber-800 border-amber-200",
      summary: "偏南/西南风易将流冰吹离岸边，行前确认接岸与出航冰况",
    };
  }
  return {
    level: "neutral",
    badge: "🔵 横向风平稳",
    cls: "bg-sky-100 text-sky-800 border-sky-200",
    summary: "偏西向风力，流冰随海流缓慢移动，接岸变化相对缓和",
  };
}

async function fetchDriftIceWeather(force = false) {
  if (state.driftIceLoading || (state.driftIceWeather && !force)) return;
  state.driftIceLoading = true;
  updateDriftIceSlots();
  try {
    const targets = [
      { key: "Abashiri", name: "网走", lat: CITIES.Abashiri.lat, lon: CITIES.Abashiri.lon },
      { key: "Shiretoko", name: "知床(宇登吕)", lat: CITIES.Shiretoko.lat, lon: CITIES.Shiretoko.lon },
    ];
    const results = {};
    await Promise.all(
      targets.map(async (t) => {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${t.lat}&longitude=${t.lon}&current=temperature_2m,wind_speed_10m,wind_direction_10m&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_direction_10m_dominant&timezone=Asia%2FTokyo&forecast_days=2`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const cur = data.current || {};
        const daily = data.daily || {};
        const wind = Math.round(cur.wind_speed_10m ?? daily.wind_speed_10m_max?.[0] ?? 0);
        const windDeg = Math.round(cur.wind_direction_10m ?? daily.wind_direction_10m_dominant?.[0] ?? 0);
        const maxWind2d = Math.round(
          Math.max(daily.wind_speed_10m_max?.[0] || 0, daily.wind_speed_10m_max?.[1] || 0, wind)
        );
        const temp =
          cur.temperature_2m !== undefined
            ? Math.round(cur.temperature_2m)
            : Math.round(daily.temperature_2m_min?.[0] ?? -5);
        const min2d = Math.round(Math.min(daily.temperature_2m_min?.[0] ?? temp, daily.temperature_2m_min?.[1] ?? temp));
        const max2d = Math.round(Math.max(daily.temperature_2m_max?.[0] ?? temp, daily.temperature_2m_max?.[1] ?? temp));
        results[t.key] = {
          name: t.name,
          temp,
          min2d,
          max2d,
          wind,
          maxWind2d,
          windDeg,
          compass: windDegToCompass(windDeg),
          assess: assessDriftIceWind(maxWind2d, windDeg),
        };
      })
    );
    state.driftIceWeather = {
      cities: results,
      updatedAt: formatDateTimeStamp(),
    };
  } catch (e) {
    state.driftIceWeather = {
      error: "Open-Meteo 实时风况暂无法获取，请使用下方日本官方流冰网站核对。",
      updatedAt: formatDateTimeStamp(),
    };
  } finally {
    state.driftIceLoading = false;
    updateDriftIceSlots();
  }
}

function parseAiDriftIce4Day(text) {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[1].trim());
    return parsed.days || parsed;
  } catch (e) {
    return null;
  }
}

async function runAiDriftIceCheck() {
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiDriftIceCheck());
  if (!state.driftIceWeather || state.driftIceWeather.error) await fetchDriftIceWeather(true);
  state.aiDriftIceLoading = true;
  updateDriftIceSlots();
  const ab = state.driftIceWeather?.cities?.Abashiri;
  const sh = state.driftIceWeather?.cities?.Shiretoko;
  const prompt = `请一次性联网检索日本官方流冰动态（第一管区海上保安本部 海氷情報センター / 網走地方気象台 流氷接岸・海氷情報 / 網走流氷砕氷船 おーろら 運航状況 / 知床ウトロ 流氷状況），并结合以下气象数据，**按日期分别给出 2027-02-21、2027-02-22、2027-02-23、2027-02-24 这 4 天**的流冰与行程影响简报。\n\n气象背景：${ab && sh ? `当前 Open-Meteo 实况：网走 ${ab.temp}°C (今明 ${ab.min2d}~${ab.max2d}°C)，风向 ${ab.compass.label}(${ab.windDeg}°)，风速 ${ab.wind}/峰值 ${ab.maxWind2d} km/h；知床宇登吕 ${sh.temp}°C (今明 ${sh.min2d}~${sh.max2d}°C)，风向 ${sh.compass.label}(${sh.windDeg}°)，风速 ${sh.wind}/峰值 ${sh.maxWind2d} km/h。` : "Open-Meteo 实况暂缺，请结合近期北海道鄂霍次克海气象与流冰规律分析。"}\n4天关键预约：\n- 2027-02-21：阿寒湖→网走（钏路知床号），观察网走流冰接岸趋势\n- 2027-02-22：15:30 网走破冰船极光号（已预付）\n- 2027-02-23：网走→知床（流冰物语号），下午知床自然中心徒步\n- 2027-02-24：08:30 知床流冰漫步（已预付），下午返程\n\n（注意：若当前日期不在2月流冰季，请如实注明最新海冰状况并结合历年2月下旬网走/知床接岸规律给出参考。）\n\n请严格返回一个 JSON 代码块（\`\`\`json ... \`\`\`），格式如下（每项文字简短精炼，中文）：\n\`\`\`json\n{\n  "summary": "一句话总览（50字以内）",\n  "days": {\n    "2027-02-21": {"status":"good|caution|danger|info","iceStatus":"冰况/接岸状态(20字内)","windWave":"风向风浪简注(20字内)","bookingImpact":"对当日行程影响(25字内)","advice":"简短建议(30字内)"},\n    "2027-02-22": {"status":"good|caution|danger|info","iceStatus":"...","windWave":"...","bookingImpact":"对15:30破冰船影响","advice":"..."},\n    "2027-02-23": {"status":"good|caution|danger|info","iceStatus":"...","windWave":"...","bookingImpact":"对流冰物语号/知床观察影响","advice":"..."},\n    "2027-02-24": {"status":"good|caution|danger|info","iceStatus":"...","windWave":"...","bookingImpact":"对08:30流冰漫步影响","advice":"..."}\n  }\n}\n\`\`\``;
  try {
    let res;
    let grounded = true;
    try {
      res = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      grounded = false;
      res = await callGeminiApi(
        `联网搜索暂不可用，请仅基于以下气象与历年2月下旬北海道流冰接岸规律，按要求返回严格JSON代码块：\n${prompt}`,
        false
      );
    }
    const daysParsed = parseAiDriftIce4Day(res.text);
    let summaryText = "";
    const jsonMatch = res.text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (jsonMatch) {
      try {
        summaryText = JSON.parse(jsonMatch[1].trim()).summary || "";
      } catch (e) {}
    }
    const cleanFallback = jsonMatch ? res.text.replace(jsonMatch[0], "").trim() : res.text.trim();
    state.aiDriftIce = {
      days: daysParsed,
      summary: summaryText || cleanFallback.slice(0, 140),
      rawFallback: daysParsed ? null : res.text,
      sources: res.sources || [],
      grounded,
      error: null,
      updatedAt: formatDateTimeStamp(),
    };
    try {
      localStorage.setItem(DRIFT_ICE_CACHE_KEY, JSON.stringify(state.aiDriftIce));
    } catch (e) {}
    pushToCloud("driftIce", state.aiDriftIce);
  } catch (err) {
    state.aiDriftIce = {
      days: null,
      summary: null,
      sources: [],
      grounded: false,
      error: err.message || "AI 请求失败",
      updatedAt: formatDateTimeStamp(),
    };
  } finally {
    state.aiDriftIceLoading = false;
    updateDriftIceSlots();
  }
}

function driftStatusBadge(status) {
  if (status === "danger") {
    return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">🔴 高风险/停航</span>';
  }
  if (status === "caution") {
    return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">🟡 离岸/注意</span>';
  }
  if (status === "good") {
    return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">🟢 接岸/利好</span>';
  }
  return '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">🔵 参考趋势</span>';
}

function renderDriftIceLinksHtml() {
  return `
    <div class="grid grid-cols-2 gap-1.5 text-[10px]">
      <a href="https://www1.kaiho.mlit.go.jp/KAN1/1center.html" target="_blank" rel="noopener" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 font-medium transition">
        <span>🛟 海保厅海氷中心</span><span class="text-sky-600">↗</span>
      </a>
      <a href="https://www1.kaiho.mlit.go.jp/KAN1/drift_ice/ice_chart/latest_icechart_jp.html" target="_blank" rel="noopener" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 font-medium transition">
        <span>🗺️ 最新海氷速報</span><span class="text-sky-600">↗</span>
      </a>
      <a href="https://www.data.jma.go.jp/abashiri/shosai/seaice_report.html" target="_blank" rel="noopener" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 font-medium transition">
        <span>❄️ 網走気象台海氷</span><span class="text-sky-600">↗</span>
      </a>
      <a href="https://www.ms-aurora.com/abashiri/" target="_blank" rel="noopener" class="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 text-slate-700 font-medium transition">
        <span>🚢 破冰船 おーろら</span><span class="text-sky-600">↗</span>
      </a>
    </div>
  `;
}

function renderDriftIceCompactHtml(dateStr) {
  const w = state.driftIceWeather;
  const cityKey = dateStr === "2027-02-23" || dateStr === "2027-02-24" ? "Shiretoko" : "Abashiri";
  const cw = w?.cities?.[cityKey];
  const ai = state.aiDriftIce;
  const dayAi = ai?.days?.[dateStr];
  let windPill = "";
  if (state.driftIceLoading && !cw) {
    windPill = '<span class="text-[10px] text-cyan-700">⏳ 加载风况...</span>';
  } else if (cw) {
    windPill = `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${cw.assess.cls}">${cw.assess.badge}</span>`;
  }
  let aiBody = "";
  if (state.aiDriftIceLoading) {
    aiBody = '<div class="text-[11px] text-indigo-800 bg-indigo-50/80 border border-indigo-200 rounded-lg px-2.5 py-2">⏳ 正在一次抓取 2/21–2/24 四日流冰情报...</div>';
  } else if (ai?.error) {
    aiBody = `<div class="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">⚠️ ${escapeHtml(ai.error)}</div>`;
  } else if (dayAi) {
    aiBody = `
      <div class="rounded-lg bg-white/90 border border-cyan-200 p-2 space-y-1 text-[11px]">
        <div class="flex items-center justify-between gap-1.5">
          <span class="font-bold text-slate-900">当日流冰研判 ${ai.grounded ? "🌐" : "🤖"}</span>
          <div class="flex items-center gap-1.5">
            ${driftStatusBadge(dayAi.status)}
            <span class="text-[10px] text-slate-400">${ai.updatedAt ? "上次更新 " + escapeHtml(ai.updatedAt) : ""}</span>
          </div>
        </div>
        <div class="text-slate-700"><b>冰况：</b>${escapeHtml(dayAi.iceStatus || "-")}</div>
        <div class="text-slate-700"><b>风浪：</b>${escapeHtml(dayAi.windWave || "-")}</div>
        <div class="text-indigo-900"><b>预约影响：</b>${escapeHtml(dayAi.bookingImpact || "-")}</div>
        <div class="text-slate-600"><b>建议：</b>${escapeHtml(dayAi.advice || "-")}</div>
      </div>
    `;
  } else if (ai?.rawFallback) {
    aiBody = `<div class="rounded-lg bg-white/90 border border-cyan-200 p-2 text-[11px] text-slate-700 leading-relaxed">${formatAiText(ai.rawFallback)}</div>`;
  } else {
    aiBody = '<div class="text-[11px] text-cyan-900/80">点击右侧按钮一次性抓取 <b>2/21–2/24</b> 四日流冰动态，各日自动分开显示（本地缓存）。</div>';
  }
  return `
    <div class="mt-2.5 rounded-xl bg-cyan-50/80 border border-cyan-200/90 p-2.5 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 min-w-0">
          <span class="text-xs font-bold text-cyan-950 shrink-0">🧊 流冰监测 (${dateStr.slice(5).replace("-", "/")})</span>
          ${windPill}
        </div>
        <button type="button" onclick="runAiDriftIceCheck()" ${state.aiDriftIceLoading ? "disabled" : ""} class="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-700 to-[#1b365d] text-white hover:opacity-95 shrink-0 disabled:opacity-60 transition">
          ${state.aiDriftIceLoading ? "抓取中..." : "✨ AI 实时抓取 4 日流冰"}
        </button>
      </div>
      ${
        cw
          ? `<div class="text-[10px] text-slate-700 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 px-0.5"><span>📍 ${cw.name}</span><span>🧭 ${cw.compass.label} ${cw.compass.short} (${cw.windDeg}°)</span><span>💨 ${cw.wind} / 峰值 ${cw.maxWind2d} km/h</span><span>🌡️ ${cw.min2d}~${cw.max2d}°C</span></div>`
          : w?.error
          ? `<div class="text-[10px] text-amber-800">${escapeHtml(w.error)}</div>`
          : ""
      }
      ${aiBody}
      <details class="text-[10px]">
        <summary class="cursor-pointer text-cyan-800 font-semibold select-none">🔗 日本官方流冰监控直达 (4站)</summary>
        <div class="mt-1.5">${renderDriftIceLinksHtml()}</div>
      </details>
    </div>
  `;
}

function renderDriftIceCardHtml() {
  const w = state.driftIceWeather;
  const ab = w?.cities?.Abashiri;
  const sh = w?.cities?.Shiretoko;
  const ai = state.aiDriftIce;
  let weatherHtml = "";
  if (state.driftIceLoading && !w) {
    weatherHtml = '<div class="text-xs text-sky-700 bg-sky-50 border border-sky-200 rounded-xl p-2.5">⏳ 正在获取网走与知床 Open-Meteo 风向/风速数据...</div>';
  } else if (w?.error) {
    weatherHtml = `<div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">${escapeHtml(w.error)}</div>`;
  } else if (ab && sh) {
    weatherHtml = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        ${[ab, sh]
          .map(
            (c) => `
              <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                <div class="flex items-center justify-between gap-1">
                  <span class="text-xs font-bold text-slate-900">📍 ${c.name}</span>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${c.assess.cls}">${c.assess.badge}</span>
                </div>
                <div class="text-[11px] text-slate-700 flex flex-wrap gap-x-2.5 gap-y-0.5">
                  <span>🌡️ ${c.temp}°C (${c.min2d}~${c.max2d}°C)</span>
                  <span>🧭 ${c.compass.label} ${c.compass.short} (${c.windDeg}°)</span>
                  <span>💨 ${c.wind} / 峰值 ${c.maxWind2d} km/h</span>
                </div>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }
  let aiDaysHtml = "";
  if (state.aiDriftIceLoading) {
    aiDaysHtml = '<div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800">✨ 正在一次性抓取 2/21–2/24 四日流冰动态...</div>';
  } else if (ai?.error) {
    aiDaysHtml = `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">⚠️ ${escapeHtml(ai.error)}</div>`;
  } else if (ai?.days) {
    aiDaysHtml = `
      <div class="space-y-2">
        <div class="flex items-center justify-between text-[11px] font-bold text-indigo-900">
          <span>${ai.grounded ? "🌐 4日 AI 实时流冰情报" : "🤖 4日 AI 风况研判（未联网）"}</span>
          <span class="font-normal text-indigo-500">${ai.updatedAt ? "上次更新 " + escapeHtml(ai.updatedAt) : ""}</span>
        </div>
        ${ai.summary ? `<p class="text-[11px] text-slate-700 bg-indigo-50/70 rounded-lg p-2 border border-indigo-100">${escapeHtml(ai.summary)}</p>` : ""}
        <div class="grid grid-cols-1 gap-1.5">
          ${DRIFT_ICE_DATES.map((d) => {
            const item = ai.days[d];
            return item
              ? `
                <div class="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] space-y-0.5">
                  <div class="flex items-center justify-between">
                    <span class="font-bold text-slate-900">${d.slice(5).replace("-", "/")} · ${DRIFT_ICE_BOOKINGS[d].split("·")[0]}</span>
                    ${driftStatusBadge(item.status)}
                  </div>
                  <div class="text-slate-700"><b>冰况：</b>${escapeHtml(item.iceStatus || "-")} ｜ <b>风浪：</b>${escapeHtml(item.windWave || "-")}</div>
                  <div class="text-indigo-900"><b>影响：</b>${escapeHtml(item.bookingImpact || "-")}</div>
                  <div class="text-slate-500"><b>建议：</b>${escapeHtml(item.advice || "-")}</div>
                </div>
              `
              : "";
          }).join("")}
        </div>
        ${
          ai.sources && ai.sources.length
            ? `<div class="pt-1 flex flex-wrap gap-1.5">${ai.sources
                .slice(0, 4)
                .map(
                  (s) =>
                    `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener" class="text-[10px] px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:underline truncate max-w-[200px]">🔗 ${escapeHtml(s.title)}</a>`
                )
                .join("")}</div>`
            : ""
        }
      </div>
    `;
  }
  return `
    <div class="bg-white rounded-2xl p-4 shadow-sm border border-cyan-200 space-y-3">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-bold text-slate-900">🧊 网走·知床流冰监测 (2/21–2/24)</h2>
          <p class="text-[11px] text-slate-500 mt-0.5">一次抓取 4 日流冰情报 · 同步显示在每日天气卡片下方</p>
        </div>
        <button type="button" onclick="fetchDriftIceWeather(true)" class="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 shrink-0 transition">
          ${state.driftIceLoading ? "刷新中..." : "🔄 刷新风况"}
        </button>
      </div>
      ${weatherHtml}
      <button type="button" onclick="runAiDriftIceCheck()" ${state.aiDriftIceLoading ? "disabled" : ""} class="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-700 to-[#1b365d] hover:opacity-95 text-white text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5 disabled:opacity-60">
        <span>${state.aiDriftIceLoading ? "⏳ 正在抓取 4 日流冰动态..." : "✨ AI 实时抓取 4 日流冰"}</span>
      </button>
      ${aiDaysHtml}
      <div class="space-y-1">
        <div class="text-[11px] font-semibold text-slate-700">日本官方流冰监控直达：</div>
        ${renderDriftIceLinksHtml()}
      </div>
    </div>
  `;
}

function updateDriftIceSlots() {
  const daySlot = document.getElementById("drift-ice-slot");
  if (daySlot && DRIFT_ICE_DATES.includes(state.selectedDate)) {
    daySlot.innerHTML = renderDriftIceCompactHtml(state.selectedDate);
  }
  const transitSlot = document.getElementById("transit-drift-ice-slot");
  if (transitSlot) {
    transitSlot.innerHTML = renderDriftIceCardHtml();
  }
}

async function buildDayContextForAi(targetDay, weatherObj) {
  const city = CITIES[targetDay.cityKey] || CITIES.Tokyo;
  const tl = getEffectiveTimelineInfo(targetDay.date).timeline;
  const timelineLines = tl
    .map((item) => {
      const tr = item.transitFromPrev ? ` [此前交通: ${item.transitFromPrev}]` : "";
      const hard = item.isHard ? " [硬性]" : "";
      const tag = item.tag ? ` [${item.tag}]` : "";
      const risk = item.riskLevel ? ` [${item.riskLevel === "high" ? "高危" : "中危"}:${item.riskNote || ""}]` : "";
      return `- ${item.time}${hard}${tag}${risk} ${item.title}: ${item.detail || ""}${tr}`;
    })
    .join("\n");
  const riskNodes = tl
    .filter((it) => it.riskLevel)
    .map((it) => `- ${it.time} ${it.title} (${it.riskLevel === "high" ? "高危" : "中危"}: ${it.riskNote || "注意防滑防磕碰"})`)
    .join("\n") || "无中高危活动";
  const dayTickets =
    TICKETS.filter((t) => t.date === targetDay.date)
      .map(
        (t) =>
          `- ${t.time} ${t.title} (${t.status}${t.openDate ? ", 开售:" + t.openDate : ""}${!IS_FRIEND_APP && t.cancelDeadline ? ", 最晚退:" + t.cancelDeadline : ""})`
      )
      .join("\n") || "无";
  const deadlineHotels = IS_FRIEND_APP
    ? "不适用"
    : HOTELS.filter((h) => h.cancelDeadline === targetDay.date)
        .map((h) => `- ${h.city} ${h.name.split(" (")[0]} (入住 ${h.checkIn}, 最晚退 ${h.cancelDeadline})`)
        .join("\n") || "无";
  const dayRoutes =
    CORRIDORS.filter((c) => c.date === targetDay.date)
      .map((c) => {
        const w = state.transitWeather[c.id];
        const aiR = state.aiTransitAdvice?.routes?.[c.id];
        const wInfo = w
          ? `Open-Meteo风险:${w.risk}, 最高风${w.wind}km/h, 雪${w.snow}cm`
          : "暂无实时气象";
        const aiInfo = aiR ? `AI实况:${aiR.impact}(${aiR.reason || ""})` : "AI实况待抓取";
        return `- ${c.title} | ${c.refBasis} | ${wInfo} | ${aiInfo}`;
      })
      .join("\n") || "当日无跨城JR/长途巴士预警段";
  let driftInfo = "当日非流冰监测核心日";
  if (DRIFT_ICE_DATES.includes(targetDay.date)) {
    const ck = targetDay.date === "2027-02-23" || targetDay.date === "2027-02-24" ? "Shiretoko" : "Abashiri";
    const cw = state.driftIceWeather?.cities?.[ck];
    const dayAi = state.aiDriftIce?.days?.[targetDay.date];
    driftInfo = `${cw ? `${cw.name} ${cw.compass.label}(${cw.windDeg}°) 风速${cw.wind}/峰值${cw.maxWind2d}km/h (${cw.assess.badge})` : "风况待加载"}；${dayAi ? `AI流冰研判:${dayAi.status} 冰况:${dayAi.iceStatus} 影响:${dayAi.bookingImpact} 建议:${dayAi.advice}` : "AI流冰情报待抓取"}`;
  }
  const wText = weatherObj
    ? `${weatherObj.source === "live" ? "Open-Meteo实时预报" : "2月历史气候参考"}: ${weatherObj.min}~${weatherObj.max}°C, ${weatherObj.desc}, 风速 ${weatherObj.wind} km/h, 降雪参考 ${weatherObj.snow} cm`
    : "暂无天气数据";
  return {
    cityName: city ? city.name : targetDay.cityKey,
    riskNodes,
    summary: `日期: ${targetDay.date} (${targetDay.weekday})\n城市: ${city ? city.name : targetDay.cityKey}\n是否朋友同行: ${targetDay.friend ? "是（朋友同行）" : "否（个人行程）"}\n住宿: ${targetDay.hotelName}\n建议出发时间: ${targetDay.departTime}\n天气: ${wText}\n当日中高危防滑节点:\n${riskNodes}\n流冰监测: ${driftInfo}\n今日相关交通预警:\n${dayRoutes}\n今日票务/预约:\n${dayTickets}${IS_FRIEND_APP ? "" : `\n今日酒店退订截止:\n${deadlineHotels}`}\n预设原始提醒: ${targetDay.notes}\n完整时间轴:\n${timelineLines}`,
  };
}

async function runAiDailyNotes(dateStr) {
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiDailyNotes(dateStr));
  const targetDay = DAYS.find((d) => d.date === dateStr);
  if (!targetDay) return;
  state.aiDailyNotesLoading[dateStr] = true;
  render({ preserveScroll: true, skipDateScroll: true });
  try {
    const w = await getWeatherForCityDate(targetDay.cityKey, targetDay.date);
    const ctx = await buildDayContextForAi(targetDay, w);
    const prompt = IS_FRIEND_APP
      ? `你是一位体贴、专业的日本冬季旅行安全管家，服务对象是一位**轻度血友病患者**（仅携带防滑冰爪，不涉及随身药物播报）。请根据以下**今天**的实时天气、路面结冰/降雪/风速、当日中高危活动、流冰与交通预警及预设提醒，生成 **4–5 条精炼、实用、温和、可直接执行的中文行动提醒**（用无序列表 - 开头，每条控制在 42 字以内，重点加粗）。\n\n必须包含以下个性化关怀维度：\n1. **防滑冰爪与保暖装备**：结合今日气温（尤其接近0°C冻融结冰或降雪）以及坡道/雪地/中高危节点，明确告知今日是否需要**随身带并佩戴防滑冰爪鞋套**、穿防滑保暖鞋（若今日乘机提醒将冰爪放入托运行李）；\n2. **防摔防磕碰与从容节奏**：针对今日中高危活动给出具体防滑防撞提醒，强调预留充足缓冲、**绝不在雪地急跑赶车**；\n3. **核心航班/交通/预约固定事实**：务必保留预设里的关键发车/登机/晚餐时间与停运应对。\n\n${ctx.summary}`
      : `你是一位专业的日本冬季（东京/北海道）旅行管家。请根据以下**今天**的实时天气、流冰状态、交通预警、硬性时间节点和预设提醒，生成 **3–5 条精炼、高优先级、可直接执行的中文行动提醒**（用无序列表 - 开头，每条控制在 35 字以内，重点加粗）。\n\n请重点覆盖：穿衣/防滑鞋具/保暖装备、出发缓冲时间、天气/流冰/JR与巴士停运应对、重要预约或酒店晚餐时间（务必保留预设中的关键固定事实）。\n\n${ctx.summary}`;
    let res;
    let usedSearch = true;
    try {
      res = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      usedSearch = false;
      res = await callGeminiApi(prompt, false);
    }
    state.aiDailyNotes[dateStr] = {
      text: res.text,
      sources: res.sources || [],
      usedSearch,
      error: null,
      updatedAt: formatDateTimeStamp(),
    };
    try {
      localStorage.setItem(AI_DAILY_NOTES_KEY, JSON.stringify(state.aiDailyNotes));
    } catch (e) {}
    pushToCloud(`${CLOUD_PATHS.aiNotes}/${dateStr}`, state.aiDailyNotes[dateStr]);
  } catch (err) {
    state.aiDailyNotes[dateStr] = { text: null, error: err.message || "AI 生成失败", updatedAt: null };
  } finally {
    state.aiDailyNotesLoading[dateStr] = false;
    render({ preserveScroll: true, skipDateScroll: true });
  }
}

function resetAiDailyNotes(dateStr) {
  delete state.aiDailyNotes[dateStr];
  try {
    localStorage.setItem(AI_DAILY_NOTES_KEY, JSON.stringify(state.aiDailyNotes));
  } catch (e) {}
  pushToCloud(`${CLOUD_PATHS.aiNotes}/${dateStr}`, null);
  render({ preserveScroll: true, skipDateScroll: true });
  showToast("已恢复今日预设提醒");
}

async function runAiTomorrowNotes(tomorrowDateStr) {
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiTomorrowNotes(tomorrowDateStr));
  const tmrDay = DAYS.find((d) => d.date === tomorrowDateStr);
  if (!tmrDay) return;
  state.aiTomorrowNotesLoading[tomorrowDateStr] = true;
  render({ preserveScroll: true, skipDateScroll: true });
  try {
    const w = await getWeatherForCityDate(tmrDay.cityKey, tmrDay.date);
    const ctx = await buildDayContextForAi(tmrDay, w);
    const todayIdx = DAYS.findIndex((d) => d.date === tomorrowDateStr) - 1;
    const todayDateStr = todayIdx >= 0 ? DAYS[todayIdx].date : null;
    const deadlineHint =
      !IS_FRIEND_APP && todayDateStr
        ? HOTELS.filter((h) => h.cancelDeadline === todayDateStr)
            .map((h) => `${h.city} ${h.name.split(" (")[0]}（今晚最晚可免费退）`)
            .join("；") || "无"
        : "无";
    const prompt = IS_FRIEND_APP
      ? `你是一位体贴、专业的日本冬季旅行安全管家，服务对象是一位**轻度血友病患者**（仅携带防滑冰爪，不涉及随身药物播报）。请根据以下**明天**的天气预报、中高危防滑节点、流冰与交通预警、早班车/航班与预设提示，生成 **4–5 条精炼的「今晚准备 & 明日提醒」**（用无序列表 - 开头，每条控制在 42 字以内，重点加粗）。\n\n必须包含：\n1. **今晚打包防滑冰爪与保暖装备**：结合明日气温、降雪与坡道/中高危节点，明确提醒今晚把**防滑冰爪鞋套**放入明日随身包（若明日乘飞机则提醒放入托运行李）；\n2. **作息与早起缓冲**：结合明日早班车/航班/天气风险给出充足出门提前量，避免雪地急赶车摔倒；\n3. **明日关键交通/预约核对**：保留预设中的车次、站点或航班截止时间要点。\n\n${ctx.summary}`
      : `你是一位专业的日本冬季（东京/北海道）旅行管家。请根据以下**明天**的天气预报、流冰状态、交通预警、早班车/巴士/预约与预设提示，为游客生成 **3–5 条精炼的「今晚准备 & 明日提醒」**（用无序列表 - 开头，每条控制在 35 字以内，重点加粗）。\n\n请重点覆盖：若天气/交通有风险是否需要提前起床/出发缓冲、今晚需打包或充电的装备、需提前核对的车票/预约/早餐安排、以及今晚酒店退订截止提醒（如有：${deadlineHint}）。\n\n${ctx.summary}`;
    let res;
    let usedSearch = true;
    try {
      res = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      usedSearch = false;
      res = await callGeminiApi(prompt, false);
    }
    state.aiTomorrowNotes[tomorrowDateStr] = {
      text: res.text,
      sources: res.sources || [],
      usedSearch,
      error: null,
      updatedAt: formatDateTimeStamp(),
    };
    try {
      localStorage.setItem(AI_TOMORROW_NOTES_KEY, JSON.stringify(state.aiTomorrowNotes));
    } catch (e) {}
    pushToCloud(`${CLOUD_PATHS.aiTomorrow}/${tomorrowDateStr}`, state.aiTomorrowNotes[tomorrowDateStr]);
  } catch (err) {
    state.aiTomorrowNotes[tomorrowDateStr] = { text: null, error: err.message || "AI 生成失败", updatedAt: null };
  } finally {
    state.aiTomorrowNotesLoading[tomorrowDateStr] = false;
    render({ preserveScroll: true, skipDateScroll: true });
  }
}

function resetAiTomorrowNotes(tomorrowDateStr) {
  delete state.aiTomorrowNotes[tomorrowDateStr];
  try {
    localStorage.setItem(AI_TOMORROW_NOTES_KEY, JSON.stringify(state.aiTomorrowNotes));
  } catch (e) {}
  pushToCloud(`${CLOUD_PATHS.aiTomorrow}/${tomorrowDateStr}`, null);
  render({ preserveScroll: true, skipDateScroll: true });
  showToast("已恢复明日预设提示");
}

const MEAL_TAGS = [
  "当地特色",
  "拉面",
  "汤咖喱",
  "海鲜/寿司",
  "成吉思汗烤肉",
  "居酒屋",
  "炸猪排/定食",
  "甜品/咖啡",
  "热汤暖胃",
  "清淡",
  "重口满足",
  "平价快吃",
  "老字号",
  "好进不排队",
  "适合朋友同行",
  "氛围感",
];
const DISH_PHOTO_CACHE = {};

function getDishFallbackStyle(genreOrDish) {
  const s = String(genreOrDish || "");
  return /拉面|ramen|面|馎饦|乌冬|荞麦/.test(s)
    ? { emoji: "🍜", bg: "from-amber-600 to-orange-500" }
    : /咖喱|curry/.test(s)
    ? { emoji: "🍛", bg: "from-orange-600 to-red-500" }
    : /海鲜|寿司|丼|蟹|鱼|sushi|kaisendon|炉端/.test(s)
    ? { emoji: "🍣", bg: "from-sky-600 to-cyan-500" }
    : /烤肉|成吉思汗|烧肉|肉|jingisukan|yakiniku/.test(s)
    ? { emoji: "🥩", bg: "from-rose-700 to-orange-600" }
    : /居酒屋|串|酒|izakaya/.test(s)
    ? { emoji: "🍢", bg: "from-amber-700 to-stone-700" }
    : /炸猪排|定食|天妇罗|tonkatsu|tempura/.test(s)
    ? { emoji: "🍱", bg: "from-yellow-600 to-amber-600" }
    : /甜品|咖啡|蛋糕|cafe|dessert/.test(s)
    ? { emoji: "☕", bg: "from-pink-600 to-rose-400" }
    : /汉堡|burger/.test(s)
    ? { emoji: "🍔", bg: "from-orange-500 to-amber-500" }
    : { emoji: "🍽️", bg: "from-slate-700 to-slate-500" };
}

const DISH_JA_MAP = {
  kaisendon: "海鮮丼",
  "seafood bowl": "海鮮丼",
  "seafood donburi": "海鮮丼",
  "soup curry": "スープカレー",
  "miso ramen": "味噌ラーメン",
  "shio ramen": "塩ラーメン",
  "shoyu ramen": "醤油ラーメン",
  ramen: "ラーメン",
  jingisukan: "ジンギスカン",
  "genghis khan": "ジンギスカン",
  "mutton barbecue": "ジンギスカン",
  izakaya: "居酒屋",
  tonkatsu: "豚カツ",
  yakitori: "焼き鳥",
  unagi: "うな丼",
  soba: "蕎麦",
  udon: "うどん",
  tempura: "天ぷら",
  sushi: "寿司",
  sashimi: "刺身",
  uni: "ウニ",
  crab: "カニ",
  "king crab": "タラバガニ",
  "hairy crab": "ケガニ",
  butadon: "豚丼",
  "pork bowl": "豚丼",
  gyudon: "牛丼",
  sukiyaki: "すき焼き",
  shabu: "しゃぶしゃぶ",
  curry: "カレーライス",
  yakiniku: "焼肉",
  "soft cream": "ソフトクリーム",
  "soft serve": "ソフトクリーム",
  parfait: "パフェ",
  hamburg: "ハンバーグ",
  hamburger: "ハンバーガー",
  katsu: "カツ丼",
  omurice: "オムライス",
  ika: "イカ",
  yakisoba: "あんかけ焼きそば",
  "ankake yakisoba": "あんかけ焼きそば",
  "kaiten sushi": "回転寿司",
  robatayaki: "炉端焼き",
  "roast beef": "ローストビーフ",
  ainu: "アイヌ料理",
  teishoku: "定食",
  "butter sandwich": "マルセイバターサンド",
  "fried chicken": "唐揚げ",
};

async function fetchWikiPageImage(host, q) {
  const url = `https://${host}/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=0&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=640&format=json&origin=*`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 99) - (b.index || 99));
  for (const p of pages) {
    const t = p?.thumbnail?.source || "";
    if (t && /^https:\/\//.test(t) && !/\.(svg|pdf)$/i.test(t.split("?")[0])) return t;
  }
  return null;
}

async function fetchDishPhotoFromWiki(query) {
  const raw = String(query || "").trim();
  if (!raw) return null;
  if (DISH_PHOTO_CACHE[raw]) return DISH_PHOTO_CACHE[raw];
  const tries = [];
  const low = raw.toLowerCase();
  for (const [k, ja] of Object.entries(DISH_JA_MAP)) {
    if (low.includes(k)) {
      tries.push(["ja.wikipedia.org", ja]);
      break;
    }
  }
  if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(raw)) tries.push(["ja.wikipedia.org", raw]);
  tries.push(["en.wikipedia.org", raw]);
  const seen = new Set();
  for (const [host, q] of tries) {
    const key = host + "::" + q;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const img = await fetchWikiPageImage(host, q);
      if (img) {
        DISH_PHOTO_CACHE[raw] = img;
        return img;
      }
    } catch (e) {}
  }
  return null;
}

async function hydrateMealPhotos(list) {
  if (!Array.isArray(list)) return;
  let changed = false;
  await Promise.all(
    list.map(async (r) => {
      if (r.photoUrl) return;
      const cands = [
        r.signatureDishQuery,
        Array.isArray(r.signatureDishes) && r.signatureDishes[0],
        r.genre,
      ].filter(Boolean);
      for (const q of cands) {
        const u = await fetchDishPhotoFromWiki(q);
        if (u) {
          r.photoUrl = u;
          changed = true;
          break;
        }
      }
    })
  );
  if (changed) {
    const m = document.getElementById("restaurant-modal");
    const b = document.getElementById("meal-modal-body");
    if (m && !m.classList.contains("hidden")) {
      const st = b ? b.scrollTop : 0;
      renderMealModal();
      if (b) b.scrollTop = st;
    }
  }
}

function buildGoogleMapsUrl(item, cityObj) {
  if (item && item.mapsQuery) {
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(item.mapsQuery);
  }
  const rawTitle = String(item?.title || "")
    .replace(/[（(][^）)]*[）)]/g, " ")
    .replace(/^(入住|退房|出发|前往|抵达|步行至|乘车前往|乘坐|午餐\s*·|晚餐\s*·|用餐\s*·)/, "")
    .trim();
  const cityName = cityObj ? cityObj.name.split("/")[0].split("·")[0] : "";
  const region = cityName && (cityName.includes("东京") || cityName.includes("富士")) ? "日本" : "北海道";
  const query = [rawTitle, cityName, region].filter(Boolean).join(" ");
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(query);
}

function buildTransitRouteUrl(prevItem, curItem, dayObj, cityObj) {
  const resolveQuery = (it) => {
    if (!it) return "";
    if (it.aiMealDetail && it.aiMealDetail.mapsQuery) return it.aiMealDetail.mapsQuery;
    if (it.mapsQuery) return it.mapsQuery;
    if (Array.isArray(it.mapsLocations) && it.mapsLocations[0]?.query) return it.mapsLocations[0].query;
    const raw = String(it.title || "")
      .replace(/[（(][^）)]*[）)]/g, " ")
      .replace(/^(入住|退房|出发|前往|抵达|步行至|乘车前往|乘坐|午餐\s*·|晚餐\s*·|用餐\s*·|早午餐\s*·)/, "")
      .trim();
    const cn = cityObj ? cityObj.name.split("/")[0].split("·")[0] : "";
    return [raw, cn].filter(Boolean).join(" ");
  };

  const tr = String(curItem?.transitFromPrev || "");
  const dest = resolveQuery(curItem);
  if (!dest) return buildGoogleMapsUrl(curItem, cityObj);

  let origin = curItem?.transitOrigin || "";
  if (!origin) {
    // If transitFromPrev explicitly quotes "「A → B」", extract A
    const bracketRoute = tr.match(/「([^」→]+?)\s*→/);
    if (bracketRoute) {
      origin = bracketRoute[1].trim();
    }
  }
  if (!origin && !prevItem && dayObj) {
    // First item of the day: start from previous night's hotel
    const startHotel = HOTELS.find((h) => h.checkIn < dayObj.date && h.checkOut >= dayObj.date);
    if (startHotel) origin = startHotel.mapsQuery || startHotel.name;
  }
  if (!origin && prevItem) {
    // Check if prevItem was an inter-city transit/flight far from curItem while transitFromPrev is a local hop
    let farApart = false;
    if (
      typeof prevItem.lat === "number" &&
      typeof prevItem.lng === "number" &&
      typeof curItem.lat === "number" &&
      typeof curItem.lng === "number"
    ) {
      const dLat = Math.abs(prevItem.lat - curItem.lat);
      const dLng = Math.abs(prevItem.lng - curItem.lng);
      farApart = dLat + dLng > 0.12;
    }
    if (farApart && (prevItem.type === "transit" || prevItem.type === "flight") && /步行|打车|巴士|市电|地铁/.test(tr)) {
      const stMatch = tr.match(/(JR[^\s步→（(]+?[站駅]|空港第2ビル駅|阿寒湖BT|函馆駅前|旭川站|富良野站|网走站|知床斜里站|标茶站|登別駅|小樽駅前)/);
      if (stMatch) {
        origin = stMatch[1].replace("BT", "温泉バスターミナル");
      } else {
        const arrowDest = String(prevItem.title || "").match(/→\s*([^)）·]+)/);
        if (arrowDest) origin = arrowDest[1].trim();
      }
    }
    if (!origin) origin = resolveQuery(prevItem);
  }

  if (!origin || origin === dest || /停留|候机|安检|机上/.test(tr)) {
    return buildGoogleMapsUrl(curItem, cityObj);
  }

  let mode = "transit";
  if (/🚆|🚇|🚌|🚋|🚃|🚡|巴士(?!站|总站|停)|电车(?!站)|地铁(?!站)|市电(?!站)|缆车(?!站)|Skyliner|快铁|特急/.test(tr)) {
    mode = "transit";
  } else if (/🚕|打车|出租|包车/.test(tr)) {
    mode = "driving";
  } else if (/🚶|步行|散步|走路/.test(tr)) {
    mode = "walking";
  }

  return (
    "https://www.google.com/maps/dir/?api=1&origin=" +
    encodeURIComponent(origin) +
    "&destination=" +
    encodeURIComponent(dest) +
    "&travelmode=" +
    mode
  );
}

function renderMapButtons(item, cityObj) {
  if (item && Array.isArray(item.mapsLocations) && item.mapsLocations.length > 0) {
    const validLocs = item.mapsLocations.filter((loc) => loc && loc.query);
    let html = validLocs
      .map(
        (loc) =>
          `<a href="${"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(loc.query)}" target="_blank" rel="noopener" class="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 transition">📍 ${escapeHtml(loc.label || "地图")}</a>`
      )
      .join("");
    if (item.type === "transit" && validLocs.length >= 2) {
      const originQ = validLocs[0].query;
      const destQ = validLocs[validLocs.length - 1].query;
      if (originQ && destQ && originQ !== destQ) {
        const dirUrl =
          "https://www.google.com/maps/dir/?api=1&origin=" +
          encodeURIComponent(originQ) +
          "&destination=" +
          encodeURIComponent(destQ) +
          "&travelmode=transit";
        html += `<a href="${dirUrl}" target="_blank" rel="noopener" title="在 Google Maps 打开本段交通线路" class="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition">🗺️ 线路导航↗</a>`;
      }
    }
    return html;
  }
  return `<a href="${buildGoogleMapsUrl(item, cityObj)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 transition">📍 地图</a>`;
}

function renderBookingButton(item) {
  if (!item || !item.bookingUrl || !/^https?:\/\//i.test(String(item.bookingUrl))) return "";
  return `<a href="${escapeHtml(item.bookingUrl)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition">📅 ${escapeHtml(item.bookingLabel || "在线预约")}</a>`;
}

function isMealNode(item) {
  if (!item || item.noAiMeal) return false;
  if (item.type !== "food") return false;
  if (item.walkFoodGuide) return false;
  const title = String(item.title || "");
  if (/自助晚餐|含在房费|酒店.*晚餐|酒店.*早餐|机上餐食|机上自购|值机托运|途中补给/.test(title)) {
    return false;
  }
  if (/下午茶|小吃|冰淇淋|霜淇淋|铜锣烧|布丁|现炸|夜帕菲|甜品|逛吃|商店街/.test(title)) {
    return false;
  }
  return true;
}

function extractTimeHHMM(timeStr, fallback = "12:00") {
  const m = String(timeStr || "").match(/(\d{1,2}):(\d{2})/);
  if (m) return `${String(m[1]).padStart(2, "0")}:${m[2]}`;
  if (/晚/.test(String(timeStr || ""))) return "18:30";
  if (/午/.test(String(timeStr || ""))) return "12:00";
  return fallback;
}

function setMealModalHeader(icon, title, subtitle) {
  const iconEl = document.getElementById("meal-modal-icon");
  const titleEl = document.getElementById("meal-modal-title");
  const subEl = document.getElementById("meal-modal-subtitle");
  if (iconEl) iconEl.textContent = icon;
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = subtitle;
}

function destroyWalkGuideMap() {
  if (walkGuideMapInst) {
    try {
      walkGuideMapInst.remove();
    } catch (e) {}
    walkGuideMapInst = null;
  }
  walkGuideMarkers = [];
}

function buildWalkRouteUrl(stops, cityName) {
  if (!Array.isArray(stops) || !stops.length) return "";
  const primary = stops.filter((s) => !s.isBackup);
  const routeStops = primary.length >= 2 ? primary : stops;
  const toPoint = (s) =>
    typeof s.lat === "number" && typeof s.lng === "number"
      ? `${s.lat},${s.lng}`
      : s.mapsQuery || `${s.name} ${cityName || ""}`.trim();
  if (routeStops.length === 1) {
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(toPoint(routeStops[0]));
  }
  const origin = encodeURIComponent(toPoint(routeStops[0]));
  const dest = encodeURIComponent(toPoint(routeStops[routeStops.length - 1]));
  const mids = routeStops.slice(1, -1).map((s) => encodeURIComponent(toPoint(s)));
  return (
    `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${origin}&destination=${dest}` +
    (mids.length ? `&waypoints=${mids.join("%7C")}` : "")
  );
}

function renderWalkGuidePinCardHtml(s, i, cityName) {
  if (!s) return "";
  const isBk = !!s.isBackup;
  const isSight = !!s.isSight;
  const mapsUrl =
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent(s.mapsQuery || `${s.name} ${cityName || ""}`);
  const cardBorder = isBk
    ? "bg-slate-50/90 border-slate-300"
    : isSight
    ? "bg-white border-sky-300 shadow-sm"
    : "bg-white border-amber-300 shadow-sm";
  const numCls = isBk
    ? "bg-slate-600 text-white"
    : isSight
    ? "bg-sky-600 text-white"
    : "bg-amber-500 text-white";
  const roleBadge = isBk
    ? isSight
      ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700">🏛️ 备选景点</span>'
      : '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700">备选</span>'
    : isSight
    ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800">🏛️ 景点</span>'
    : '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">推荐</span>';
  const orderBoxCls = isBk
    ? "bg-white border-slate-200"
    : isSight
    ? "bg-sky-50/70 border-sky-200/80"
    : "bg-indigo-50/70 border-indigo-200/80";
  const orderLabelCls = isBk ? "text-slate-700" : isSight ? "text-sky-900" : "text-indigo-900";
  const orderLabel = isSight ? "🏛️ 看什么 / 怎么玩：" : "🥢 点什么 / 逛什么：";
  return `
    <div class="rounded-2xl border ${cardBorder} p-3 space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-start gap-2 min-w-0">
          <span class="shrink-0 w-5 h-5 rounded-full ${numCls} text-[11px] font-bold flex items-center justify-center mt-0.5">${i + 1}</span>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-bold text-slate-900 leading-snug">${escapeHtml(s.name)}</span>
              ${roleBadge}
              ${renderCashOnlyBadge(s.cashOnly)}
              ${s.tag ? `<span class="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">${escapeHtml(s.tag)}</span>` : ""}
            </div>
            ${s.openHours ? `<div class="text-[10px] text-slate-500 mt-0.5">🕒 ${escapeHtml(s.openHours)}</div>` : ""}
          </div>
        </div>
        <a href="${mapsUrl}" target="_blank" rel="noopener" class="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-bold px-2.5 py-1 rounded-full bg-sky-600 hover:bg-sky-500 text-white transition">📍 导航</a>
      </div>
      ${
        s.whatToOrder
          ? `<div class="rounded-xl ${orderBoxCls} border px-2.5 py-1.5 text-[11px] text-slate-800 leading-relaxed"><b class="${orderLabelCls}">${orderLabel}</b>${escapeHtml(s.whatToOrder)}</div>`
          : ""
      }
      ${s.note ? `<div class="text-[11px] text-slate-600 leading-relaxed">📝 ${escapeHtml(s.note)}</div>` : ""}
    </div>
  `;
}

function switchWalkGuideMode(mode) {
  state.walkGuideMode = mode === "map" ? "map" : "list";
  renderMealModal();
}

function selectWalkGuidePin(idx, panToPin = true) {
  const ctx = state.mealModalCtx;
  const stops = ctx?.walkFoodGuide?.stops;
  if (!Array.isArray(stops) || idx < 0 || idx >= stops.length) return;
  state.walkGuideSelectedIdx = idx;
  const cardEl = document.getElementById("walk-guide-pin-card");
  if (cardEl) {
    cardEl.innerHTML = renderWalkGuidePinCardHtml(stops[idx], idx, ctx.cityName);
  }
  document.querySelectorAll(".walk-pill-btn").forEach((btn) => {
    const bIdx = Number(btn.getAttribute("data-stop-idx"));
    const isBk = stops[bIdx]?.isBackup;
    const isSight = stops[bIdx]?.isSight;
    if (bIdx === idx) {
      btn.className = "walk-pill-btn shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1b365d] text-white shadow-sm transition";
    } else {
      btn.className = `walk-pill-btn shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
        isBk
          ? "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
          : isSight
          ? "bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100"
          : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
      }`;
    }
  });
  walkGuideMarkers.forEach((mObj) => {
    if (!mObj || !mObj.marker) return;
    const isSel = mObj.idx === idx;
    const el = typeof mObj.marker.getElement === "function" ? mObj.marker.getElement() : null;
    const pin = el ? el.querySelector(".walk-pin") : null;
    if (pin) {
      if (isSel) pin.classList.add("active");
      else pin.classList.remove("active");
    }
    if (typeof mObj.marker.setZIndexOffset === "function") {
      mObj.marker.setZIndexOffset(isSel ? 1000 : mObj.isBackup ? 10 : 100);
    }
  });
  const s = stops[idx];
  if (panToPin && walkGuideMapInst && typeof s.lat === "number" && typeof s.lng === "number") {
    try {
      walkGuideMapInst.panTo([s.lat, s.lng], { animate: true });
    } catch (e) {}
  }
}

function initWalkGuideMap(stops) {
  destroyWalkGuideMap();
  const container = document.getElementById("walk-guide-map");
  if (!container) return;
  const geoStops = (stops || [])
    .map((s, idx) => ({ s, idx }))
    .filter((x) => typeof x.s.lat === "number" && typeof x.s.lng === "number");
  if (typeof window === "undefined" || typeof window.L === "undefined") {
    container.innerHTML =
      '<div class="h-full flex flex-col items-center justify-center text-center p-4 text-slate-600 space-y-1.5"><div class="text-lg">🗺️</div><div class="text-xs font-bold text-slate-800">离线或地图组件加载中</div><div class="text-[11px] text-slate-500">可先点击下方「在 Google Maps 打开串联步行路线」或切回「📋 列表」模式查看定位。</div></div>';
    return;
  }
  if (!geoStops.length) {
    container.innerHTML =
      '<div class="h-full flex items-center justify-center text-xs text-slate-500 p-4">暂无可标注坐标的点位，请使用下方 Google Maps 定位。</div>';
    return;
  }
  try {
    const L = window.L;
    const map = L.map(container, {
      zoomControl: true,
      attributionControl: false,
      scrollWheelZoom: true,
    });
    walkGuideMapInst = map;
    const tileLayer = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
      }
    );
    let fallbackAdded = false;
    tileLayer.on("tileerror", () => {
      if (!fallbackAdded && walkGuideMapInst === map) {
        fallbackAdded = true;
        L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", { maxZoom: 18 }).addTo(map);
      }
    });
    tileLayer.addTo(map);

    const primaryPts = geoStops.filter((x) => !x.s.isBackup).map((x) => [x.s.lat, x.s.lng]);
    if (primaryPts.length >= 2) {
      L.polyline(primaryPts, {
        color: "#0284c7",
        weight: 3,
        opacity: 0.85,
        dashArray: "6 6",
      }).addTo(map);
    } else if (geoStops.length >= 2) {
      L.polyline(
        geoStops.map((x) => [x.s.lat, x.s.lng]),
        {
          color: "#64748b",
          weight: 2.5,
          opacity: 0.7,
          dashArray: "5 5",
        }
      ).addTo(map);
    }

    const bounds = [];
    geoStops.forEach(({ s, idx }) => {
      const isBk = !!s.isBackup;
      const isSight = !!s.isSight;
      const isSel = idx === state.walkGuideSelectedIdx;
      const pinKind = isBk ? "backup" : isSight ? "sight" : "primary";
      const icon = L.divIcon({
        className: "",
        html: `<div class="walk-pin ${pinKind}${isSel ? " active" : ""}">${idx + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([s.lat, s.lng], {
        icon,
        zIndexOffset: isSel ? 1000 : isBk ? 10 : 100,
      }).addTo(map);
      marker.on("click", () => selectWalkGuidePin(idx, true));
      walkGuideMarkers.push({ idx, isBackup: isBk, marker });
      bounds.push([s.lat, s.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 16);
    } else {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    }
    setTimeout(() => {
      if (walkGuideMapInst === map) {
        try {
          map.invalidateSize();
        } catch (e) {}
      }
    }, 80);
  } catch (err) {
    container.innerHTML = `<div class="h-full flex items-center justify-center text-xs text-rose-700 p-4">地图初始化失败：${escapeHtml(err.message || "未知错误")}</div>`;
  }
}

function openMealModal(dateStr, idx) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return;
  const timeline = getEffectiveTimelineInfo(dateStr).timeline;
  const item = timeline[idx];
  if (!item) return;
  const prevItem = idx > 0 ? timeline[idx - 1] : null;
  const nextItem = idx < timeline.length - 1 ? timeline[idx + 1] : null;
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const defaultLoc = prevItem
    ? `${city.name} · ${String(prevItem.title || "").replace(/[（(][^）)]*[）)]/g, "").trim()}附近`
    : city.name;
  const isSharedMeal = inferItemScope(dayObj, item) === "shared";
  state.mealModalCtx = {
    date: dateStr,
    idx,
    mealTitle: item.title,
    defaultTime: extractTimeHHMM(item.time, /晚/.test(item.title) ? "18:30" : "12:00"),
    location: defaultLoc,
    customNote: "",
    cityKey: dayObj.cityKey,
    cityName: city.name,
    isFriendDay: isSharedMeal,
    prevItem,
    nextItem,
    item,
    fromSaved: false,
  };
  state.mealSelectedTags = isSharedMeal ? ["当地特色", "适合朋友同行"] : ["当地特色"];
  state.mealView = "form";
  state.mealLoading = false;
  state.mealResults = null;
  state.mealSelectedIdx = -1;
  state.mealError = null;
  destroyWalkGuideMap();
  setMealModalHeader("🍽️", "AI 推荐餐厅", `${dateStr} · ${item.title} (${city.name})`);
  document.getElementById("restaurant-modal").classList.remove("hidden");
  renderMealModal();
}

function openSavedMealDetail(dateStr, idx) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return;
  const timeline = getEffectiveTimelineInfo(dateStr).timeline;
  const item = timeline[idx];
  if (!item || !item.aiMealDetail) return openMealModal(dateStr, idx);
  const prevItem = idx > 0 ? timeline[idx - 1] : null;
  const nextItem = idx < timeline.length - 1 ? timeline[idx + 1] : null;
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const isSharedMeal = inferItemScope(dayObj, item) === "shared";
  state.mealModalCtx = {
    date: dateStr,
    idx,
    mealTitle: item.title,
    defaultTime: extractTimeHHMM(item.time, "12:00"),
    location: city.name,
    customNote: "",
    cityKey: dayObj.cityKey,
    cityName: city.name,
    isFriendDay: isSharedMeal,
    prevItem,
    nextItem,
    item,
    fromSaved: true,
  };
  const detailObj = Object.assign({}, item.aiMealDetail);
  if (!detailObj.bookingUrl && item.bookingUrl) detailObj.bookingUrl = item.bookingUrl;
  if (!detailObj.bookingLabel && item.bookingLabel) detailObj.bookingLabel = item.bookingLabel;
  state.mealSelectedTags = isSharedMeal ? ["当地特色", "适合朋友同行"] : ["当地特色"];
  state.mealResults = [detailObj];
  state.mealSelectedIdx = 0;
  state.mealView = "detail";
  state.mealLoading = false;
  state.mealError = null;
  destroyWalkGuideMap();
  setMealModalHeader(
    "🍽️",
    detailObj.isPreset ? "预设餐厅详情" : "已选定餐厅详情",
    `${dateStr} · ${detailObj.isPreset ? "预设餐厅详情" : "已选定餐厅详情"}`
  );
  document.getElementById("restaurant-modal").classList.remove("hidden");
  renderMealModal();
  if (!detailObj.photoUrl) hydrateMealPhotos(state.mealResults);
}

function openWalkFoodGuide(dateStr, idx) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return;
  const timeline = getEffectiveTimelineInfo(dateStr).timeline;
  const item = timeline[idx];
  if (!item || !item.walkFoodGuide) return;
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const guide = item.walkFoodGuide;
  const stopsCount = Array.isArray(guide.stops) ? guide.stops.length : 0;
  state.mealModalCtx = {
    date: dateStr,
    idx,
    mealTitle: item.title,
    cityKey: dayObj.cityKey,
    cityName: city.name,
    item,
    walkFoodGuide: guide,
    fromSaved: true,
  };
  state.mealView = "walkGuide";
  state.walkGuideMode = "list";
  state.walkGuideSelectedIdx = 0;
  state.mealLoading = false;
  state.mealError = null;
  destroyWalkGuideMap();
  setMealModalHeader("🍡", "逛吃攻略", `${dateStr} · 共 ${stopsCount} 处（列表 / 地图切换）`);
  document.getElementById("restaurant-modal").classList.remove("hidden");
  renderMealModal();
}

function closeMealModal() {
  destroyWalkGuideMap();
  const modal = document.getElementById("restaurant-modal");
  if (modal) modal.classList.add("hidden");
}

function toggleMealTag(tag) {
  const i = state.mealSelectedTags.indexOf(tag);
  if (i >= 0) state.mealSelectedTags.splice(i, 1);
  else state.mealSelectedTags.push(tag);
  renderMealModal();
}

function syncMealInputs() {
  const tEl = document.getElementById("meal-time-input");
  const lEl = document.getElementById("meal-location-input");
  const cEl = document.getElementById("meal-custom-input");
  if (state.mealModalCtx) {
    if (tEl) state.mealModalCtx.defaultTime = tEl.value;
    if (lEl) state.mealModalCtx.location = lEl.value;
    if (cEl) state.mealModalCtx.customNote = cEl.value;
  }
}

function locateForMeal() {
  syncMealInputs();
  const btn = document.getElementById("btn-meal-locate");
  if (!navigator.geolocation) return void showToast("当前设备不支持定位，已保留预设区域");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "定位中...";
  }
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`;
        const res = await fetch(url);
        const data = await res.json();
        const locStr = [
          data.city || data.locality || data.principalSubdivision,
          data.locality !== data.city ? data.locality : "",
        ]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (locStr && state.mealModalCtx) {
          state.mealModalCtx.location = locStr;
          showToast("📍 已更新当前位置");
        }
      } catch (e) {
        showToast("逆地理编码失败，已保留当前输入");
      } finally {
        renderMealModal();
      }
    },
    () => {
      showToast("定位未授权，已使用当前城市/上一站");
      renderMealModal();
    },
    { timeout: 6000 }
  );
}

function parseMealJson(text) {
  const m = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = m ? m[1].trim() : text.trim();
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : Array.isArray(parsed.restaurants) ? parsed.restaurants : null;
  } catch (e) {
    return null;
  }
}

async function runAiMealRecommend() {
  syncMealInputs();
  if (!state.geminiApiKey) return void openAiSettingsModal(() => runAiMealRecommend());
  const ctx = state.mealModalCtx;
  if (!ctx) return;
  const hardStops =
    getEffectiveTimelineInfo(ctx.date)
      .timeline.filter((x) => x.isHard)
      .map((x) => `${x.time} ${x.title}`)
      .join("、") || "无";
  const w = await getWeatherForCityDate(ctx.cityKey, ctx.date);
  const wStr = w ? `${w.min}~${w.max}°C, ${w.desc}, 风速${w.wind}km/h` : "冬季低温";
  state.mealLoading = true;
  state.mealError = null;
  state.mealView = "list";
  ctx.fromSaved = false;
  renderMealModal();
  const tagsStr = state.mealSelectedTags.length ? state.mealSelectedTags.join("、") : "不限（推荐当地高口碑）";
  const partyNote = ctx.isFriendDay
    ? "2人朋友同行（推荐完整点餐请给出适合2人分享的组合，含主菜+配菜/小食+饮品及总价估算）"
    : "1人独行（推荐完整点餐请给出适合1人的套餐/单品+饮品及总价估算）";
  const prompt = `你是一位精通日本（东京/北海道）美食与行程规划的向导。请联网检索真实存在的附近餐厅，为用户推荐 **3–5 家** 最适合的餐厅。\n\n用餐信息：\n- 日期与时段：${ctx.date} ${ctx.defaultTime}（原节点：${ctx.mealTitle}）\n- 同行人数：${partyNote}\n- 所在位置/区域：${ctx.location}（城市：${ctx.cityName}）\n- 偏好标签：${tagsStr}\n- 补充要求：${ctx.customNote || "无"}\n- 当日天气：${wStr}\n- 前一站：${ctx.prevItem ? `${ctx.prevItem.time} ${ctx.prevItem.title}` : "无"}\n- 后一站：${ctx.nextItem ? `${ctx.nextItem.time} ${ctx.nextItem.title}` : "无"}\n- 当日硬性节点：${hardStops}\n\n请从「要求符合度、距离、对行程的影响、营业时间、排队多少」五个维度综合评估，严格返回一个 JSON 代码块（\`\`\`json ... \`\`\`），格式如下（确保是真实存在的店名）：\n\`\`\`json\n{\n  "restaurants": [\n    {\n      "name": "真实店名（可附日文名）",\n      "genre": "菜系/类型",\n      "googleRating": "4.3",\n      "reviewCount": "1,240条评价",\n      "priceRange": "人均价格(如¥1,500–2,500)",\n      "distance": "距当前位置/上一站距离与步行时间",\n      "openHours": "营业时间与是否匹配当前时段",\n      "queueLevel": "排队程度(如: 几乎免排/约15分钟/热门需排队)",\n      "itineraryImpact": "对前后行程的影响评估",\n      "summary": "简短一句话简介",\n      "signatureDishes": ["特色菜1", "特色菜2", "特色菜3"],\n      "signatureDishQuery": "用于检索菜品图的英文关键词（如 Miso Ramen / Soup Curry / Kaisendon / Jingisukan）",\n      "recommendedOrder": "完整点餐建议（主菜 + 配菜/小食 + 饮品 + 预估总价日元，可直接照着点）",\n      "reason": "结合偏好/天气/行程的推荐理由",\n      "address": "详细地址",\n      "mapsQuery": "Google Maps 搜索关键词（日文店名 + 城市）",\n      "transitFromPrev": "从上一站到餐厅的紧凑交通建议（如 🚶 步行约 6 分钟）",\n      "transitToNext": "从餐厅到下一站的紧凑交通建议（如 🚋 函馆市电 2 路 · 约 10 分钟）"\n    }\n  ]\n}\n\`\`\``;
  try {
    let res;
    let usedSearch = true;
    try {
      res = await callGeminiApi(prompt, true);
    } catch (searchErr) {
      if (isGeminiAuthOrQuotaError(searchErr)) throw searchErr;
      usedSearch = false;
      res = await callGeminiApi(
        `联网搜索暂受限，请基于你所知的真实高口碑餐厅，按要求严格返回 JSON 代码块：\n${prompt}`,
        false
      );
    }
    const list = parseMealJson(res.text);
    if (!list || !list.length) throw new Error("未能解析餐厅 JSON 列表，请重试或换个表述。");
    state.mealResults = list;
    state.mealSources = res.sources || [];
    state.mealUsedSearch = usedSearch;
    state.mealView = "list";
    hydrateMealPhotos(list);
  } catch (err) {
    state.mealError = err.message || "AI 推荐失败";
  } finally {
    state.mealLoading = false;
    renderMealModal();
  }
}

function selectMealDetail(i) {
  state.mealSelectedIdx = i;
  state.mealView = "detail";
  renderMealModal();
}

function backToMealList() {
  state.mealView = "list";
  renderMealModal();
}

function backToMealForm() {
  if (state.mealModalCtx) state.mealModalCtx.fromSaved = false;
  state.mealView = "form";
  renderMealModal();
}

function copyRecommendedOrder() {
  const r = state.mealResults?.[state.mealSelectedIdx];
  if (r && r.recommendedOrder) copyText(`${r.name} 点餐建议：${r.recommendedOrder}`);
}

function applySelectedMeal() {
  const ctx = state.mealModalCtx;
  const r = state.mealResults?.[state.mealSelectedIdx];
  if (!ctx || !r) return;
  const dayObj = DAYS.find((d) => d.date === ctx.date);
  if (!dayObj) return;
  const tlInfo = getEffectiveTimelineInfo(ctx.date);
  const baseList = tlInfo.timeline.map((x) => Object.assign({}, x));
  const idx = ctx.idx;
  if (!baseList[idx]) return;
  const origScope = inferItemScope(dayObj, baseList[idx]);
  const dishes =
    (Array.isArray(r.signatureDishes)
      ? r.signatureDishes
      : Array.isArray(r.recommendedDishes)
      ? r.recommendedDishes
      : []
    ).join("、") ||
    r.recommendedDishes ||
    "";
  const mealPrefix = /晚/.test(ctx.mealTitle) ? "晚餐" : /午/.test(ctx.mealTitle) ? "午餐" : "用餐";
  const ratingText = r.googleRating ? `⭐${r.googleRating}` : "";
  baseList[idx] = {
    ...baseList[idx],
    scope: origScope,
    time: ctx.defaultTime || baseList[idx].time,
    title: `${mealPrefix} · ${r.name}`,
    detail: `${ratingText ? ratingText + " · " : ""}${r.summary || r.reason || ""}${dishes ? "｜特色：" + dishes : ""}`,
    type: "food",
    tag: r.genre || "AI推荐",
    mapsQuery: r.mapsQuery || `${r.name} ${ctx.cityName}`,
    transitFromPrev: r.transitFromPrev || baseList[idx].transitFromPrev,
    aiMealDetail: Object.assign({}, r),
  };
  if (idx < baseList.length - 1 && r.transitToNext && inferItemScope(dayObj, baseList[idx + 1]) === origScope) {
    baseList[idx + 1] = { ...baseList[idx + 1], transitFromPrev: r.transitToNext };
  }
  const summary = `已选定${mealPrefix}餐厅「${r.name}」（点击该餐厅可查看 AI 详情与点餐单）`;
  saveTimelineOverride(ctx.date, baseList, summary, null, {
    forceShared: origScope === "shared",
    forcePrivate: origScope !== "shared",
  });
  closeMealModal();
  render({ preserveScroll: true, skipDateScroll: true });
  showToast(`✅ 已更新为「${r.name}」`);
}

function renderDishBanner(r, heightCls = "h-24") {
  const fb = getDishFallbackStyle(
    (r.signatureDishQuery || "") +
      " " +
      (r.genre || "") +
      " " +
      (Array.isArray(r.signatureDishes) ? r.signatureDishes.join(" ") : "")
  );
  const photo = r.photoUrl || "";
  return `
    <div class="relative w-full ${heightCls} rounded-xl overflow-hidden bg-gradient-to-br ${fb.bg} flex items-center justify-center shrink-0">
      <div class="text-white/95 flex flex-col items-center justify-center gap-0.5 select-none">
        <span class="text-3xl">${fb.emoji}</span>
        <span class="text-[10px] font-semibold opacity-90 px-2 truncate max-w-[90%]">${escapeHtml((Array.isArray(r.signatureDishes) && r.signatureDishes[0]) || r.genre || "特色料理")}</span>
      </div>
      ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(r.name)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'" class="absolute inset-0 w-full h-full object-cover" />` : ""}
      ${r.googleRating ? `<span class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/80 backdrop-blur text-amber-300 text-[11px] font-bold shadow">⭐ ${escapeHtml(r.googleRating)}</span>` : ""}
    </div>
  `;
}

function renderMealModal() {
  const body = document.getElementById("meal-modal-body");
  const ctx = state.mealModalCtx;
  if (!body || !ctx) return;
  if (state.mealView === "form") {
    body.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label class="block text-[11px] font-semibold text-slate-700 mb-1" for="meal-time-input">用餐时间</label>
          <input id="meal-time-input" type="time" value="${escapeHtml(ctx.defaultTime)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500" />
        </div>
        <div>
          <label class="block text-[11px] font-semibold text-slate-700 mb-1" for="meal-location-input">所在位置 / 区域</label>
          <div class="flex gap-1.5">
            <input id="meal-location-input" type="text" value="${escapeHtml(ctx.location)}" placeholder="例如 函馆朝市附近" class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500" />
            <button id="btn-meal-locate" type="button" onclick="locateForMeal()" class="px-2 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-semibold shrink-0">📍 定位当前位置</button>
          </div>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-[11px] font-semibold text-slate-700">偏好 Tag 多选（可组合）</span>
          <span class="text-[10px] text-slate-500">${ctx.isFriendDay ? "👥 按2人同行推荐点餐" : "🧑 按1人独行推荐点餐"}</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          ${MEAL_TAGS.map(
            (tag) =>
              `<button type="button" onclick="toggleMealTag('${tag}')" class="px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${state.mealSelectedTags.includes(tag) ? "bg-orange-500 text-white border-orange-500 shadow-sm" : "bg-slate-50 text-slate-700 border-slate-200 hover:border-orange-300"}">${tag}</button>`
          ).join("")}
        </div>
      </div>

      <div>
        <label class="block text-[11px] font-semibold text-slate-700 mb-1" for="meal-custom-input">自定义补充要求（可选）</label>
        <input id="meal-custom-input" type="text" value="${escapeHtml(ctx.customNote)}" placeholder="如：不吃生食、想找能刷卡的店、预算¥2000内..." class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-500" />
      </div>

      <button type="button" onclick="runAiMealRecommend()" class="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:opacity-95 text-white font-bold text-xs shadow-sm transition">
        ✨ AI 推荐餐厅
      </button>
    `;
  } else if (state.mealView === "list") {
    if (state.mealLoading) {
      body.innerHTML = `<div class="py-8 text-center text-xs text-orange-800 space-y-2"><div class="text-2xl animate-pulse">🍜</div><div>正在检索「${escapeHtml(ctx.location)}」附近符合偏好的餐厅...</div></div>`;
    } else if (state.mealError) {
      body.innerHTML = `
        <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">⚠️ ${escapeHtml(state.mealError)}</div>
        <button type="button" onclick="backToMealForm()" class="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold">🔄 重选 Tag 重新生成</button>
      `;
    } else if (state.mealResults && state.mealResults.length) {
      const sourcesHtml =
        state.mealUsedSearch && Array.isArray(state.mealSources) && state.mealSources.length
          ? `<div class="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 mt-1"><span>🌐 来源：</span>${state.mealSources
              .slice(0, 4)
              .map(
                (s) =>
                  `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-orange-600 truncate max-w-[180px]">${escapeHtml(s.title || "网页来源")}</a>`
              )
              .join(" · ")}</div>`
          : "";
      body.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-slate-600">${state.mealUsedSearch ? "🌐 实时联网推荐（评分/营业时间优先参考 Google Maps 与官网）" : "🤖 AI 推荐（未联网）"} · 点击卡片看详情与点餐单</span>
          <button type="button" onclick="backToMealForm()" class="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0">🔄 重选 Tag</button>
        </div>
        ${sourcesHtml}
        <div class="space-y-3">
          ${state.mealResults
            .map((r, i) => {
              const sigStr =
                (Array.isArray(r.signatureDishes)
                  ? r.signatureDishes
                  : Array.isArray(r.recommendedDishes)
                  ? r.recommendedDishes
                  : []
                ).join("、") || "";
              return `
                <button type="button" onclick="selectMealDetail(${i})" class="w-full text-left p-2.5 rounded-2xl bg-slate-50 hover:bg-orange-50/70 border border-slate-200 hover:border-orange-300 transition space-y-2 shadow-sm">
                  ${renderDishBanner(r, "h-28")}
                  <div class="space-y-1 px-0.5">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <div class="text-sm font-bold text-slate-900">${escapeHtml(r.name)}</div>
                        <div class="text-[11px] text-orange-700 font-medium">${escapeHtml(r.genre || "")} ${r.reviewCount ? "· " + escapeHtml(r.reviewCount) : ""} ${r.priceRange ? "· " + escapeHtml(r.priceRange) : ""}</div>
                      </div>
                      <span class="text-[11px] text-slate-400 shrink-0">详情 →</span>
                    </div>
                    <p class="text-[11px] text-slate-700 leading-snug">${escapeHtml(r.summary || "")}</p>
                    ${sigStr ? `<div class="text-[11px] text-slate-800"><b>特色菜：</b>${escapeHtml(sigStr)}</div>` : ""}
                    <div class="text-[11px] text-indigo-900 leading-snug"><b>理由：</b>${escapeHtml(r.reason || "")}</div>
                    <div class="flex flex-wrap gap-1 pt-0.5">
                      ${r.distance ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">📏 ${escapeHtml(r.distance)}</span>` : ""}
                      ${r.queueLevel ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">⏱️ ${escapeHtml(r.queueLevel)}</span>` : ""}
                      ${r.openHours ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">🕒 ${escapeHtml(r.openHours)}</span>` : ""}
                      ${r.itineraryImpact ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">📅 ${escapeHtml(r.itineraryImpact)}</span>` : ""}
                    </div>
                  </div>
                </button>
              `;
            })
            .join("")}
        </div>
      `;
    }
  } else if (state.mealView === "detail") {
    const r = state.mealResults?.[state.mealSelectedIdx];
    if (!r) return backToMealList();
    const sigArr = Array.isArray(r.signatureDishes)
      ? r.signatureDishes
      : Array.isArray(r.recommendedDishes)
      ? r.recommendedDishes
      : [];
    const mapsUrl = buildGoogleMapsUrl(
      { mapsQuery: r.mapsQuery || `${r.name} ${ctx.cityName}`, title: r.name },
      CITIES[ctx.cityKey]
    );
    const bookingUrl = r.bookingUrl || (ctx.item && ctx.item.bookingUrl) || "";
    const bookingLabel = r.bookingLabel || (ctx.item && ctx.item.bookingLabel) || "前往在线预约";
    const hasBookingLink = /^https?:\/\//i.test(String(bookingUrl));
    const reservationText = r.reservationDetail || r.queueLevel || "";
    body.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        ${ctx.fromSaved ? `<span class="text-[11px] font-bold text-emerald-700">${r.isPreset ? "📌 预设精选餐厅" : "✅ 当前已选餐厅"}</span>` : '<button type="button" onclick="backToMealList()" class="text-[11px] font-semibold text-slate-600 hover:text-slate-900">← 返回列表</button>'}
        <button type="button" onclick="backToMealForm()" class="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700">🔄 重选/换一家</button>
      </div>

      ${renderDishBanner(r, "h-40")}

      <div class="space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <h4 class="text-base font-bold text-slate-900">${escapeHtml(r.name)}</h4>
          ${r.googleRating ? `<span class="shrink-0 text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">⭐ ${escapeHtml(r.googleRating)}</span>` : ""}
        </div>
        <div class="text-xs text-orange-700 font-medium">${escapeHtml(r.genre || "")} ${r.reviewCount ? "· " + escapeHtml(r.reviewCount) : ""} ${r.priceRange ? "· " + escapeHtml(r.priceRange) : ""}</div>
        <p class="text-xs text-slate-700 leading-relaxed">${escapeHtml(r.summary || "")}</p>
      </div>

      ${
        sigArr.length
          ? `<div class="rounded-xl bg-amber-50/70 border border-amber-200 p-2.5 space-y-1"><div class="text-[11px] font-bold text-amber-900">🥢 特色菜</div><div class="flex flex-wrap gap-1.5">${sigArr.map((d) => `<span class="text-[11px] px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-950 font-medium">${escapeHtml(d)}</span>`).join("")}</div></div>`
          : ""
      }

      ${
        r.recommendedOrder
          ? `<div class="rounded-xl bg-indigo-50/80 border border-indigo-200 p-3 space-y-1.5"><div class="flex items-center justify-between gap-2"><span class="text-[11px] font-bold text-indigo-900">🧾 推荐完整点餐 (${ctx.isFriendDay ? "2人同行" : "1人独行"})</span><button type="button" onclick="copyRecommendedOrder()" class="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100">📋 复制点餐</button></div><p class="text-xs text-slate-800 leading-relaxed">${escapeHtml(r.recommendedOrder)}</p></div>`
          : ""
      }

      ${
        reservationText || hasBookingLink
          ? `<div class="rounded-xl ${hasBookingLink ? "bg-emerald-50/80 border-emerald-200" : "bg-sky-50/70 border-sky-200"} border p-3 space-y-2">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-[11px] font-bold ${hasBookingLink ? "text-emerald-900" : "text-sky-900"}">📅 预约与排队详情</span>
                ${r.queueLevel ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border ${hasBookingLink ? "border-emerald-200 text-emerald-800" : "border-sky-200 text-sky-800"}">⏱️ ${escapeHtml(r.queueLevel)}</span>` : ""}
              </div>
              ${reservationText ? `<p class="text-xs text-slate-800 leading-relaxed">${escapeHtml(reservationText)}</p>` : ""}
              ${hasBookingLink ? `<a href="${escapeHtml(bookingUrl)}" target="_blank" rel="noopener" class="block w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold text-center shadow-sm transition">📅 ${escapeHtml(bookingLabel)} →</a>` : ""}
            </div>`
          : ""
      }

      <div class="space-y-1.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200">
        <div><b>💡 推荐理由：</b>${escapeHtml(r.reason || "-")}</div>
        <div><b>📍 地址：</b>${escapeHtml(r.address || "请在 Google 地图中查看")}</div>
        <div><b>📏 距离：</b>${escapeHtml(r.distance || "-")}</div>
        <div><b>🕒 营业时间：</b>${escapeHtml(r.openHours || "-")}</div>
        <div><b>⏱️ 排队预估：</b>${escapeHtml(r.queueLevel || "-")}</div>
        <div><b>📅 对行程影响：</b>${escapeHtml(r.itineraryImpact || "-")}</div>
        ${r.transitFromPrev ? `<div class="pt-1 border-t border-slate-200 text-[11px] text-slate-600"><b>去程交通：</b>${escapeHtml(r.transitFromPrev)}</div>` : ""}
        ${r.transitToNext ? `<div class="text-[11px] text-slate-600"><b>前往下一站：</b>${escapeHtml(r.transitToNext)}</div>` : ""}
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        <a href="${mapsUrl}" target="_blank" rel="noopener" class="py-2.5 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold text-center transition">
          📍 在 Google 地图中打开
        </a>
        ${
          ctx.fromSaved
            ? '<button type="button" onclick="backToMealForm()" class="py-2.5 px-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-white text-xs font-bold transition">🔄 更换其他餐厅</button>'
            : '<button type="button" onclick="applySelectedMeal()" class="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition">✅ 选定并更新行程</button>'
        }
      </div>
    `;
  } else if (state.mealView === "walkGuide") {
    destroyWalkGuideMap();
    const g = ctx.walkFoodGuide;
    if (!g || !Array.isArray(g.stops)) {
      closeMealModal();
      return;
    }
    const sightCount = g.stops.filter((s) => s.isSight && !s.isBackup).length;
    const foodCount = g.stops.filter((s) => !s.isSight && !s.isBackup).length;
    const backupCount = g.stops.filter((s) => s.isBackup).length;
    const countParts = [];
    if (sightCount) countParts.push(`景点 ${sightCount}`);
    if (foodCount) countParts.push(`美食 ${foodCount}`);
    if (backupCount) countParts.push(`备选 ${backupCount}`);
    const isMap = state.walkGuideMode === "map";
    const selIdx = Math.min(Math.max(0, state.walkGuideSelectedIdx || 0), Math.max(0, g.stops.length - 1));
    state.walkGuideSelectedIdx = selIdx;
    const routeUrl = buildWalkRouteUrl(g.stops, ctx.cityName);

    const toggleBarHtml = `
      <div class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
        <button type="button" onclick="switchWalkGuideMode('list')" class="py-1.5 px-2.5 rounded-lg text-xs font-bold transition ${
          !isMap ? "bg-white text-[#1b365d] shadow-sm" : "text-slate-600 hover:text-slate-900"
        }">📋 列表模式</button>
        <button type="button" onclick="switchWalkGuideMode('map')" class="py-1.5 px-2.5 rounded-lg text-xs font-bold transition ${
          isMap ? "bg-white text-[#1b365d] shadow-sm" : "text-slate-600 hover:text-slate-900"
        }">🗺️ 地图模式</button>
      </div>
    `;

    const routeBtnHtml = routeUrl
      ? `<a href="${routeUrl}" target="_blank" rel="noopener" class="block w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:opacity-95 text-white text-xs font-bold text-center shadow-sm transition">🧭 在 Google Maps 打开串联步行路线</a>`
      : "";

    let contentHtml = "";
    if (!isMap) {
      contentHtml = `
        <div class="space-y-2.5">
          ${g.stops.map((s, i) => renderWalkGuidePinCardHtml(s, i, ctx.cityName)).join("")}
        </div>
      `;
    } else {
      const pillsHtml = g.stops
        .map((s, i) => {
          const isSel = i === selIdx;
          const isBk = !!s.isBackup;
          const isSight = !!s.isSight;
          const cls = isSel
            ? "walk-pill-btn shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1b365d] text-white shadow-sm transition"
            : `walk-pill-btn shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                isBk
                  ? "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                  : isSight
                  ? "bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100"
                  : "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100"
              }`;
          const shortName = String(s.name || "").replace(/[（(][^）)]*[）)]/g, "").trim().slice(0, 8);
          return `<button type="button" data-stop-idx="${i}" onclick="selectWalkGuidePin(${i}, true)" class="${cls}">${i + 1}. ${escapeHtml(shortName)}</button>`;
        })
        .join("");

      contentHtml = `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-[10px] text-slate-500 px-0.5 flex-wrap gap-1">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block"></span>景点</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>推荐美食</span>
              <span class="inline-flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-slate-500 inline-block"></span>备选</span>
            </div>
            <span>虚线串联步行路线</span>
          </div>
          <div id="walk-guide-map" class="w-full h-64 rounded-2xl border border-slate-200 overflow-hidden z-0 relative bg-slate-100"></div>
          <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">${pillsHtml}</div>
          <div id="walk-guide-pin-card">${renderWalkGuidePinCardHtml(g.stops[selIdx], selIdx, ctx.cityName)}</div>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200 p-3 space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <h4 class="text-sm font-bold text-amber-950 leading-snug">🍡 ${escapeHtml(g.title || ctx.mealTitle || "逛吃攻略")}</h4>
          <span class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-amber-900 border border-amber-200">${countParts.join(" · ")}</span>
        </div>
        ${g.subtitle ? `<div class="text-[11px] font-medium text-amber-800">${escapeHtml(g.subtitle)}</div>` : ""}
        ${g.tips ? `<p class="text-[11px] text-slate-700 leading-relaxed pt-1 border-t border-amber-200/70">💡 ${escapeHtml(g.tips)}</p>` : ""}
      </div>

      ${toggleBarHtml}
      ${contentHtml}
      ${routeBtnHtml}

      <button type="button" onclick="closeMealModal()" class="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition">关闭攻略</button>
    `;

    if (isMap) {
      initWalkGuideMap(g.stops);
    }
  }
  if (window.lucide) lucide.createIcons();
}

function scrollActiveDateIntoView() {
  const strip = document.getElementById("date-strip");
  if (!strip) return;
  if (typeof state._dateStripScrollLeft === "number") {
    strip.scrollLeft = state._dateStripScrollLeft;
    state._dateStripScrollLeft = null;
  }
  const behavior = state._dateStripScrollBehavior || "auto";
  state._dateStripScrollBehavior = "auto";
  const activeBtn = strip.querySelector(`button[data-date="${state.selectedDate}"]`);
  if (activeBtn) {
    const targetLeft = Math.max(
      0,
      (activeBtn.offsetLeft || 0) - (strip.clientWidth || 0) / 2 + (activeBtn.offsetWidth || 0) / 2
    );
    try {
      if (typeof strip.scrollTo === "function") strip.scrollTo({ left: targetLeft, behavior });
      else strip.scrollLeft = targetLeft;
    } catch (e) {
      strip.scrollLeft = targetLeft;
    }
  }
}

function render(opts) {
  const preserveScroll = !(opts && opts.preserveScroll === false);
  const main = document.getElementById("main-content");
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const savedScrollY =
    (preserveScroll &&
      ((typeof window.scrollY === "number" ? window.scrollY : 0) ||
        (document.documentElement && document.documentElement.scrollTop) ||
        (document.body && document.body.scrollTop))) ||
    0;
  const prevMinHeight = main && main.style ? main.style.minHeight : "";
  if (preserveScroll && savedScrollY > 0 && main && main.style && main.offsetHeight) {
    main.style.minHeight = main.offsetHeight + "px";
  }
  updateAiKeyDot();
  const headerBadge = document.getElementById("header-friend-badge");
  const jumpBtnLabel = document.getElementById("btn-jump-label");
  if (headerBadge) {
    if (state.activeTab === "itinerary" && dayObj.friend) headerBadge.classList.remove("hidden");
    else headerBadge.classList.add("hidden");
  }
  const defDate = getDefaultDate();
  if (jumpBtnLabel) jumpBtnLabel.textContent = defDate === TRIP_START ? "回到Day 1" : "回到今日";
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    const isActive = btn.dataset.tab === state.activeTab;
    btn.classList.toggle("text-[#1b365d]", isActive);
    btn.classList.toggle("font-semibold", isActive);
    btn.classList.toggle("bg-sky-50", isActive);
    btn.classList.toggle("text-slate-400", !isActive);
    btn.classList.toggle("font-medium", !isActive);
  });
  if (state.activeTab === "itinerary") {
    renderItinerary(main, dayObj);
    if (!(preserveScroll && opts && opts.skipDateScroll)) {
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(scrollActiveDateIntoView);
      else scrollActiveDateIntoView();
    }
  } else if (state.activeTab === "bookings") {
    renderBookings(main);
  } else {
    renderTransit(main);
  }
  if (window.lucide) lucide.createIcons();
  if (preserveScroll && savedScrollY > 0) {
    const restore = () => {
      try {
        if (typeof window.scrollTo === "function") window.scrollTo({ top: savedScrollY, behavior: "instant" });
      } catch (e) {
        try {
          window.scrollTo(0, savedScrollY);
        } catch (e2) {}
      }
      if (main && main.style) main.style.minHeight = prevMinHeight;
    };
    restore();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        restore();
        requestAnimationFrame(restore);
      });
    }
  } else if (main && main.style && main.style.minHeight !== prevMinHeight) {
    main.style.minHeight = prevMinHeight;
  }
}

function renderTagBadge(tag, isHard) {
  let pills = "";
  if (tag) {
    let cls = "bg-slate-100 text-slate-600";
    if (tag.includes("已预付")) cls = "bg-emerald-100 text-emerald-800";
    else if (tag.includes("已订") || tag.includes("已预约")) cls = "bg-sky-100 text-sky-800";
    else if (tag.includes("需预约")) cls = "bg-amber-100 text-amber-800";
    else if (tag.includes("暂定")) cls = "bg-violet-100 text-violet-800";
    else if (tag.includes("硬性")) cls = "bg-rose-100 text-rose-700";
    pills += `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded ${cls}">${escapeHtml(tag)}</span>`;
  }
  if (isHard && !(tag && tag.includes("硬性"))) {
    pills += '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">🔒 硬性</span>';
  }
  return pills;
}

function renderCashOnlyBadge(cashOnly) {
  if (!cashOnly) return "";
  return '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-yellow-100 text-amber-900 border border-amber-300">💴 现金Only</span>';
}

function renderTransitPayBadge(pay) {
  if (!pay) return "";
  const p = String(pay).trim();
  if (!p) return "";
  if (p.includes("已预购")) {
    return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-300">🎫 ${escapeHtml(p)}</span>`;
  }
  if (p.includes("SUICA")) {
    return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">💳 ${escapeHtml(p)}</span>`;
  }
  if (p.includes("非接触式支付")) {
    return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">💳 ${escapeHtml(p)}</span>`;
  }
  return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">💴 ${escapeHtml(p)}</span>`;
}

function formatTransitTextHtml(text) {
  const esc = escapeHtml(text || "");
  return esc.replace(/\((现金(?:·整理券)?)\)/g, '(<strong class="font-bold text-rose-700">$1</strong>)');
}

function parseTimeToMinutes(str) {
  const m = String(str || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatMinutesToHHMM(totalMins) {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMins)));
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function formatRemainMins(mins) {
  const r = Math.max(0, Math.round(mins));
  if (r < 60) return `${r} 分钟`;
  const h = Math.floor(r / 60);
  const m = r % 60;
  return m === 0 ? `${h} 小时` : `${h} 小时 ${m} 分`;
}

function parseTransitDurationMins(text) {
  const s = String(text || "");
  let total = 0;
  let found = false;
  const hrRe = /(\d+(?:\.\d+)?)\s*小时(?:\s*(\d+)\s*分)?/g;
  let hm;
  while ((hm = hrRe.exec(s)) !== null) {
    total += Math.round(Number(hm[1]) * 60) + (hm[2] ? Number(hm[2]) : 0);
    found = true;
  }
  const minRe = /(\d+)(?:\s*[–\-~]\s*(\d+))?\s*分(?:钟)?/g;
  let mm;
  while ((mm = minRe.exec(s)) !== null) {
    // Avoid double-counting minutes already captured in "X小时Y分"
    const before = s.slice(Math.max(0, mm.index - 4), mm.index);
    if (/小时\s*$/.test(before)) continue;
    const a = Number(mm[1]);
    const b = mm[2] ? Number(mm[2]) : a;
    total += Math.round((a + b) / 2);
    found = true;
  }
  return found && total > 0 ? total : 12;
}

function getDayTimezoneInfo(dateStr) {
  if (IS_FRIEND_APP && dateStr === "2027-02-10") {
    return { timeZone: "Asia/Shanghai", tzLabel: "CST" };
  }
  return { timeZone: "Asia/Tokyo", tzLabel: "JST" };
}

function getRealClockInTz(timeZone) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => {
      map[p.type] = p.value;
    });
    const hour = Number(map.hour) % 24;
    const minute = Number(map.minute) || 0;
    return {
      dateStr: `${map.year}-${map.month}-${map.day}`,
      minutes: hour * 60 + minute,
    };
  } catch (e) {
    const now = new Date();
    const y = now.getFullYear();
    const mo = String(now.getMonth() + 1).padStart(2, "0");
    const da = String(now.getDate()).padStart(2, "0");
    return {
      dateStr: `${y}-${mo}-${da}`,
      minutes: now.getHours() * 60 + now.getMinutes(),
    };
  }
}

function getActiveClockForDay(dayDate) {
  const { timeZone, tzLabel } = getDayTimezoneInfo(dayDate);
  if (state.simTimeEnabled && typeof state.simTimeMinutes === "number") {
    return { active: true, isSim: true, minutes: state.simTimeMinutes, tzLabel };
  }
  const real = getRealClockInTz(timeZone);
  if (real.dateStr === dayDate) {
    return { active: true, isSim: false, minutes: real.minutes, tzLabel };
  }
  return { active: false, isSim: false, minutes: null, tzLabel };
}

function getDaySimRange(timeline) {
  const minsList = (timeline || [])
    .map((it) => parseTimeToMinutes(it.time))
    .filter((v) => v !== null);
  if (!minsList.length) return { min: 420, max: 1380, mid: 690 };
  const first = minsList[0];
  const last = minsList[minsList.length - 1];
  const min = Math.max(0, Math.floor((first - 45) / 5) * 5);
  const max = Math.min(1435, Math.ceil((last + 45) / 5) * 5);
  const mid =
    minsList.length >= 2
      ? Math.round((minsList[0] + minsList[1]) / 10) * 5
      : first;
  return { min, max: Math.max(min + 60, max), mid };
}

function toggleSimTime() {
  state.simTimeEnabled = !state.simTimeEnabled;
  if (state.simTimeEnabled) {
    const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
    const tl = getEffectiveTimelineInfo(dayObj.date).timeline;
    const range = getDaySimRange(tl);
    state.simTimeMinutes = range.mid;
  }
  render();
}

function onSimTimeInput(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return;
  state.simTimeMinutes = num;
  const readout = document.getElementById("sim-time-readout");
  if (readout) readout.textContent = formatMinutesToHHMM(num);
  const btnLabel = document.getElementById("sim-time-btn-label");
  if (btnLabel) btnLabel.textContent = `模拟 ${formatMinutesToHHMM(num)}`;
  updateTimelineNowIndicator();
}

function setSimTimePreset(mins) {
  state.simTimeEnabled = true;
  state.simTimeMinutes = Math.max(0, Math.min(1435, Math.round(mins / 5) * 5));
  const slider = document.getElementById("sim-time-slider");
  if (slider) slider.value = String(state.simTimeMinutes);
  onSimTimeInput(state.simTimeMinutes);
}

function updateTimelineNowIndicator() {
  const container = document.getElementById("timeline-container");
  if (!container) return;
  const dateStr = container.getAttribute("data-date");
  const dayObj = DAYS.find((d) => d.date === dateStr);
  const marker = document.getElementById("timeline-now-marker");
  const fill = document.getElementById("timeline-progress-fill");
  if (!dayObj || !marker || !fill) return;

  const tl = getEffectiveTimelineInfo(dayObj.date).timeline || [];
  const clk = getActiveClockForDay(dayObj.date);

  const nodeEls = container.querySelectorAll("[data-tl-node]");
  const trEls = container.querySelectorAll("[data-tl-transit]");

  if (!clk.active || !tl.length) {
    marker.classList.add("hidden");
    fill.classList.add("hidden");
    nodeEls.forEach((el) => el.classList.remove("timeline-item-past"));
    trEls.forEach((el) => el.classList.remove("timeline-transit-past"));
    return;
  }

  // Build ordered timeline anchors (major nodes + transit sub-nodes)
  const anchors = [];
  let prevNodeMins = null;
  tl.forEach((item, idx) => {
    const nodeMins = parseTimeToMinutes(item.time);
    const nodeEl = container.querySelector(`[data-tl-node="${idx}"]`);
    if (nodeMins === null || !nodeEl) return;
    const yNode = (nodeEl.offsetTop || 0) + 18;
    if (idx > 0 && item.transitFromPrev && prevNodeMins !== null && nodeMins > prevNodeMins) {
      const trEl = container.querySelector(`[data-tl-transit="${idx}"]`);
      if (trEl) {
        const gap = nodeMins - prevNodeMins;
        const rawDur = parseTransitDurationMins(item.transitFromPrev);
        const clampedDur = Math.max(
          Math.min(5, Math.floor(gap * 0.35)),
          Math.min(rawDur, Math.floor(gap * 0.72))
        );
        const departMins = Math.max(prevNodeMins + 1, nodeMins - clampedDur);
        if (departMins < nodeMins) {
          const yTr = (trEl.offsetTop || 0) + Math.round((trEl.offsetHeight || 22) / 2);
          anchors.push({
            mins: departMins,
            y: yTr,
            kind: "transit",
            idx,
            title: item.title,
            isHard: !!item.isHard,
            transitText: item.transitFromPrev,
          });
        }
      }
    }
    anchors.push({
      mins: nodeMins,
      y: yNode,
      kind: "node",
      idx,
      title: item.title,
      isHard: !!item.isHard,
    });
    prevNodeMins = nodeMins;
  });

  if (!anchors.length) {
    marker.classList.add("hidden");
    fill.classList.add("hidden");
    return;
  }

  const nowMins = clk.minutes;
  const trimTitle = (t) => {
    const s = String(t || "").replace(/（[^）]*）|\([^)]*\)/g, "").trim();
    return s.length > 14 ? s.slice(0, 14) + "…" : s;
  };

  let yNow = anchors[0].y;
  let statusText = "";
  let pct = 0;
  let urgent = false;

  const first = anchors[0];
  const last = anchors[anchors.length - 1];

  if (nowMins < first.mins) {
    yNow = Math.max(6, first.y - 14);
    const remain = first.mins - nowMins;
    pct = 0;
    urgent = first.isHard && remain <= 30;
    statusText = `距首项「${trimTitle(first.title)}」还有 ${formatRemainMins(remain)}`;
  } else if (nowMins >= last.mins) {
    yNow = Math.min(Math.max(last.y + 20, (container.offsetHeight || last.y + 20) - 8), last.y + 36);
    pct = 100;
    statusText = "今日行程已全部到达尾声";
  } else {
    let segIdx = 0;
    for (let k = 0; k < anchors.length - 1; k++) {
      if (nowMins >= anchors[k].mins && nowMins < anchors[k + 1].mins) {
        segIdx = k;
        break;
      }
    }
    const a = anchors[segIdx];
    const b = anchors[segIdx + 1];
    const span = Math.max(1, b.mins - a.mins);
    const frac = Math.max(0, Math.min(1, (nowMins - a.mins) / span));
    yNow = a.y + frac * (b.y - a.y);
    const remain = b.mins - nowMins;
    pct = Math.round(frac * 100);
    urgent = b.isHard && remain <= 30;

    if (b.kind === "transit") {
      statusText = `距出发(交通)还有 ${formatRemainMins(remain)} · ${pct}%`;
    } else if (a.kind === "transit") {
      statusText = `在途 → 距「${trimTitle(b.title)}」还有 ${formatRemainMins(remain)} · ${pct}%`;
    } else {
      statusText = `距下一站「${trimTitle(b.title)}」还有 ${formatRemainMins(remain)} · ${pct}%`;
    }
  }

  // Dim passed nodes & transit sub-nodes strictly above the red dot
  const anchorByNodeIdx = new Map();
  const anchorByTrIdx = new Map();
  anchors.forEach((an) => {
    if (an.kind === "node") anchorByNodeIdx.set(an.idx, an);
    else if (an.kind === "transit") anchorByTrIdx.set(an.idx, an);
  });

  nodeEls.forEach((el) => {
    const idx = Number(el.getAttribute("data-tl-node"));
    const an = anchorByNodeIdx.get(idx);
    if (an && an.mins <= nowMins) {
      el.classList.add("timeline-item-past");
    } else {
      el.classList.remove("timeline-item-past");
    }
  });
  trEls.forEach((el) => {
    const idx = Number(el.getAttribute("data-tl-transit"));
    const an = anchorByTrIdx.get(idx);
    if (an && an.mins <= nowMins) {
      el.classList.add("timeline-transit-past");
    } else {
      el.classList.remove("timeline-transit-past");
    }
  });

  // Update vertical red progress line & floating red dot/arrow marker
  const fillHeight = Math.max(0, yNow - 24);
  fill.style.height = `${fillHeight}px`;
  fill.classList.remove("hidden");

  marker.style.top = `${yNow}px`;
  marker.classList.remove("hidden");

  const simStatusEl = document.getElementById("sim-time-status");
  if (simStatusEl) {
    simStatusEl.textContent = `${urgent ? "⚠️ " : ""}${statusText}（点击时间轴红点可展开/收起详情胶囊）`;
  }

  const pillClass = urgent
    ? "bg-rose-600 text-white border-rose-700 shadow-md"
    : "bg-white/95 text-rose-700 border-rose-300 shadow-sm";
  const barTrack = urgent ? "bg-rose-400/50" : "bg-rose-100";
  const barFill = urgent ? "bg-amber-300" : "bg-rose-500";
  const simBadge = clk.isSim
    ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold ${urgent ? "bg-white/20 text-white" : "bg-rose-100 text-rose-700"}">模拟</span>`
    : "";

  const pillHtml = state.tlNowPillOpen
    ? `
      <span class="timeline-now-arrow"></span>
      <div onclick="toggleTimelineNowPill()" title="点击收起" class="timeline-now-pill inline-flex flex-col rounded-lg border px-2 py-1 backdrop-blur-sm ${pillClass}">
        <div class="flex items-center gap-1 text-[10px] font-bold leading-tight whitespace-nowrap overflow-hidden">
          <span>${formatMinutesToHHMM(nowMins)} ${clk.tzLabel}</span>
          ${simBadge}
          <span class="font-medium truncate">${urgent ? "⚠️ " : ""}${escapeHtml(statusText)}</span>
          <span class="ml-1 opacity-60 text-[9px]">✕</span>
        </div>
        <div class="w-full h-1 rounded-full ${barTrack} mt-0.5 overflow-hidden">
          <div class="h-full rounded-full ${barFill}" style="width:${pct}%"></div>
        </div>
      </div>
    `
    : "";

  marker.innerHTML = `
    <button type="button" onclick="toggleTimelineNowPill()" aria-label="查看当前时间进度" title="${formatMinutesToHHMM(nowMins)} ${clk.tzLabel} · ${escapeHtml(statusText)}（点击展开/收起）" class="timeline-now-hit">
      <span class="timeline-now-dot"></span>
    </button>
    ${pillHtml}
  `;
}

function toggleTimelineNowPill() {
  state.tlNowPillOpen = !state.tlNowPillOpen;
  updateTimelineNowIndicator();
}

function renderItinerary(container, dayObj) {
  const oldStrip = document.getElementById("date-strip");
  const prevStripScrollLeft = oldStrip ? oldStrip.scrollLeft : null;
  state._dateStripScrollLeft = prevStripScrollLeft;
  state._dateStripScrollBehavior = prevStripScrollLeft !== null ? "smooth" : "auto";
  const idx = DAYS.findIndex((d) => d.date === dayObj.date);
  const tomorrowObj = idx < DAYS.length - 1 ? DAYS[idx + 1] : null;
  const city = CITIES[dayObj.cityKey] || CITIES.Tokyo;
  const matchingDeadlines = IS_FRIEND_APP ? [] : HOTELS.filter((h) => h.cancelDeadline === dayObj.date);
  const tlInfo = getEffectiveTimelineInfo(dayObj.date);
  const activeTimeline = tlInfo.timeline;

  const datePillsHtml = DAYS.map((d, i) => {
    const active = d.date === dayObj.date;
    const mDay = d.date.slice(5).replace("-", "/");
    const hasDeadline = !IS_FRIEND_APP && HOTELS.some((h) => h.cancelDeadline === d.date);
    let cls = "bg-white border-slate-200 text-slate-700";
    if (d.friend && !active) cls = "bg-amber-50 border-amber-300 text-amber-900";
    if (active) {
      cls = d.friend
        ? "bg-amber-500 border-amber-600 text-white shadow-md scale-[1.03]"
        : "bg-[#1b365d] border-[#1b365d] text-white shadow-md scale-[1.03]";
    }
    return `
      <button data-date="${d.date}" onclick="selectDate('${d.date}')" class="shrink-0 flex flex-col items-center px-3 py-2 rounded-2xl border transition ${cls} relative">
        ${hasDeadline ? '<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white" title="酒店退订截止日"></span>' : ""}
        <span class="text-[10px] opacity-80">D${i + 1} · ${d.weekday}</span>
        <span class="text-xs font-bold mt-0.5">${mDay}</span>
        <span class="text-[10px] truncate max-w-[46px] mt-0.5 ${active ? "text-white/90" : d.friend ? "text-amber-700 font-medium" : "text-slate-500"}">${(CITIES[d.cityKey] || CITIES.Tokyo).name.split("/")[0].split("·")[0]}</span>
      </button>
    `;
  }).join("");

  const dropdownOptions = DAYS.map(
    (d, i) => `
      <option value="${d.date}" ${d.date === dayObj.date ? "selected" : ""}>
        Day ${i + 1} (${d.date} ${d.weekday}) - ${(CITIES[d.cityKey] || CITIES.Tokyo).name} ${d.friend ? "★共同行程" : ""}${d.tentative ? " [暂定]" : ""}
      </option>
    `
  ).join("");

  const farewellText = IS_FRIEND_APP
    ? "祝返回福州一路平安顺遂，期待下一次冬日之约！"
    : "祝返回温哥华一路平安，期待下一次日本冬日之旅。";

  container.innerHTML = `
    <section class="space-y-2">
      <div class="flex items-center justify-between gap-2">
        <select id="date-dropdown" onchange="selectDate(this.value)" class="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#1b365d]">
          ${dropdownOptions}
        </select>
      </div>
      <div id="date-strip" class="flex gap-2 overflow-x-auto no-scrollbar pb-1 pt-1">
        ${datePillsHtml}
      </div>
    </section>

    <section id="deadline-advisor-slot" class="${IS_FRIEND_APP ? "hidden" : ""}"></section>

    <section class="rounded-2xl p-4 shadow-sm border ${dayObj.friend ? "friend-glow border-amber-300" : "bg-white border-slate-200"}">
      <div class="flex items-start justify-between gap-2">
        <div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[11px] font-bold px-2 py-0.5 rounded-md ${dayObj.friend ? "bg-amber-500 text-white" : "bg-[#1b365d] text-white"}">Day ${idx + 1}</span>
            <span class="text-xs font-medium text-slate-500">${dayObj.date} ${dayObj.weekday}</span>
            ${dayObj.friend ? '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900">👥 共同行程</span>' : IS_FRIEND_APP ? '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">✈️ 个人往返</span>' : ""}
            ${dayObj.tentative ? '<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200">⏳ 暂定/待定方案</span>' : ""}
          </div>
          <h1 class="text-lg font-bold text-slate-900 mt-1.5 leading-snug">${dayObj.title}</h1>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2.5 mt-3 text-xs">
        <div class="bg-white/80 rounded-xl p-2.5 border border-slate-200/70">
          <div class="text-slate-400 text-[10px] flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3"></i> 建议出发时间</div>
          <div class="font-semibold text-slate-800 mt-0.5">${dayObj.departTime}</div>
        </div>
        <div class="bg-white/80 rounded-xl p-2.5 border border-slate-200/70">
          <div class="text-slate-400 text-[10px] flex items-center gap-1"><i data-lucide="bed-double" class="w-3 h-3"></i> 当晚住宿</div>
          <div class="font-semibold text-slate-800 mt-0.5 line-clamp-2">${dayObj.hotelName}</div>
        </div>
      </div>

      <div id="today-weather-box" class="mt-2.5 bg-sky-50/90 border border-sky-200/80 rounded-xl p-2.5 flex items-center justify-between">
        <div class="text-xs text-sky-900">正在加载 ${city.name} 天气...</div>
      </div>

      ${DRIFT_ICE_DATES.includes(dayObj.date) ? '<div id="drift-ice-slot"></div>' : ""}

      <div class="mt-2.5 bg-white/85 rounded-xl p-2.5 border border-slate-200/70 text-xs text-slate-700 leading-relaxed space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-semibold text-slate-900">${IS_FRIEND_APP ? "📌 专属安全与出行贴士" : "📌 注意事项"}</span>
          <div class="flex items-center gap-1.5 shrink-0">
            ${state.aiDailyNotes[dayObj.date]?.text ? `<button type="button" onclick="resetAiDailyNotes('${dayObj.date}')" class="text-[10px] font-semibold text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded border border-slate-200 bg-white">↺ 恢复预设</button>` : ""}
            <button type="button" onclick="runAiDailyNotes('${dayObj.date}')" ${state.aiDailyNotesLoading[dayObj.date] ? "disabled" : ""} class="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-gradient-to-r from-[#1b365d] to-indigo-600 text-white hover:opacity-95 disabled:opacity-60 transition">
              ${state.aiDailyNotesLoading[dayObj.date] ? "更新中..." : "✨ AI 更新提醒"}
            </button>
          </div>
        </div>
        ${
          state.aiDailyNotesLoading[dayObj.date]
            ? `<div class="text-[11px] text-indigo-700">⏳ 正在结合今日天气、路面防滑与交通情报生成${IS_FRIEND_APP ? "专属健康防滑" : "实时"}提醒...</div>`
            : state.aiDailyNotes[dayObj.date]?.error
            ? `<div class="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">⚠️ ${escapeHtml(state.aiDailyNotes[dayObj.date].error)}</div><div>${dayObj.notes}</div>`
            : state.aiDailyNotes[dayObj.date]?.text
            ? `<div class="text-[11px] text-slate-800 bg-indigo-50/70 border border-indigo-100 rounded-lg p-2 space-y-1"><div class="flex items-center justify-between text-[10px] font-bold text-indigo-900"><span>✨ ${IS_FRIEND_APP ? "AI 专属安全与防滑提醒（仅本人可见）" : "AI 实时行动提醒"}</span><span class="font-normal text-indigo-500">${state.aiDailyNotes[dayObj.date].updatedAt || ""}</span></div><div class="leading-relaxed">${formatAiText(state.aiDailyNotes[dayObj.date].text)}</div></div><details class="text-[10px] text-slate-500"><summary class="cursor-pointer select-none">查看预设原始提醒</summary><div class="mt-1 text-slate-600">${dayObj.notes}</div></details>`
            : `<div>${dayObj.notes}</div>`
        }
      </div>
    </section>

    <section class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
      <div class="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <h2 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <i data-lucide="list-ordered" class="w-4 h-4 text-[#1b365d]"></i>
          <span>当日时间轴与市内/城际交通</span>
        </h2>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="toggleSimTime()" class="text-[10px] font-bold px-2 py-1 rounded-lg border transition ${state.simTimeEnabled ? "bg-rose-600 text-white border-rose-600 shadow-sm" : "bg-slate-50 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border-slate-200"}">
            ⏱️ <span id="sim-time-btn-label">${state.simTimeEnabled ? `模拟 ${formatMinutesToHHMM(typeof state.simTimeMinutes === "number" ? state.simTimeMinutes : getDaySimRange(activeTimeline).mid)}` : "模拟时间"}</span>
          </button>
          ${
            tlInfo.isCustomized
              ? `<button onclick="resetAiTimeline('${dayObj.date}')" class="text-[11px] font-semibold text-indigo-600 hover:underline">↺ 恢复原定</button>`
              : ""
          }
        </div>
      </div>
      ${(() => {
        if (!state.simTimeEnabled) return "";
        const simRange = getDaySimRange(activeTimeline);
        const tzInfo = getDayTimezoneInfo(dayObj.date);
        const curSim = Math.max(
          simRange.min,
          Math.min(simRange.max, typeof state.simTimeMinutes === "number" ? state.simTimeMinutes : simRange.mid)
        );
        state.simTimeMinutes = curSim;
        const firstM = parseTimeToMinutes(activeTimeline[0]?.time) ?? simRange.min;
        const lastM = parseTimeToMinutes(activeTimeline[activeTimeline.length - 1]?.time) ?? simRange.max;
        const midM = Math.round((firstM + lastM) / 10) * 5;
        return `
          <div class="mb-3 p-2.5 rounded-xl bg-rose-50/90 border border-rose-200 space-y-2">
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="font-bold text-rose-900 flex items-center gap-1">⏱️ 模拟当前时间 <span class="text-[10px] font-normal text-rose-600">(${tzInfo.tzLabel} · 仅本机预览)</span></span>
              <span id="sim-time-readout" class="font-mono font-bold text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-200">${formatMinutesToHHMM(curSim)}</span>
            </div>
            <input id="sim-time-slider" type="range" min="${simRange.min}" max="${simRange.max}" step="5" value="${curSim}" oninput="onSimTimeInput(this.value)" class="w-full accent-rose-600 cursor-pointer h-1.5" />
            <div id="sim-time-status" class="text-[10px] text-rose-700 font-medium truncate"></div>
            <div class="flex items-center justify-between gap-1 flex-wrap text-[10px]">
              <div class="flex items-center gap-1 flex-wrap">
                <button type="button" onclick="setSimTimePreset(${Math.max(simRange.min, firstM - 20)})" class="px-1.5 py-0.5 rounded bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 font-medium">首项前</button>
                <button type="button" onclick="setSimTimePreset(${simRange.mid})" class="px-1.5 py-0.5 rounded bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 font-medium">早间</button>
                <button type="button" onclick="setSimTimePreset(${midM})" class="px-1.5 py-0.5 rounded bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 font-medium">午间</button>
                <button type="button" onclick="setSimTimePreset(${Math.min(simRange.max, lastM + 15)})" class="px-1.5 py-0.5 rounded bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 font-medium">结束后</button>
              </div>
              <button type="button" onclick="toggleSimTime()" class="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold hover:bg-rose-700">关闭模拟</button>
            </div>
          </div>
        `;
      })()}
      <button onclick="openReplanModal()" class="w-full mb-3 text-xs font-semibold bg-gradient-to-r from-[#1b365d] to-indigo-700 text-white py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition">
        <span>✨ AI 分析调整当日后续行程</span>
      </button>
      ${
        tlInfo.isCustomized
          ? `<div class="mb-3 p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950"><div class="flex items-center justify-between text-[11px] font-bold text-indigo-900 mb-0.5"><span>✨ 已应用 AI 调整方案</span><span class="font-normal text-indigo-500">${tlInfo.updatedAt}</span></div><p class="leading-relaxed">${escapeHtml(tlInfo.summary)}</p></div>`
          : ""
      }
      <div id="timeline-container" data-date="${dayObj.date}" class="relative timeline-line space-y-2.5">
        <div id="timeline-progress-fill" class="timeline-progress-fill hidden"></div>
        <div id="timeline-now-marker" class="timeline-now-marker hidden"></div>
        ${activeTimeline
          .map((item, itemIdx) => {
            const typeMap = {
              transit: { bg: "bg-blue-100 text-blue-700", icon: "train-front" },
              flight: { bg: "bg-indigo-100 text-indigo-700", icon: "plane" },
              spot: { bg: "bg-emerald-100 text-emerald-700", icon: "camera" },
              food: { bg: "bg-orange-100 text-orange-700", icon: "utensils" },
              hotel: { bg: "bg-purple-100 text-purple-700", icon: "building-2" },
              friend: { bg: "bg-amber-100 text-amber-700", icon: "users" },
            };
            const t = typeMap[item.type] || typeMap.spot;
            const showMealBtn = isMealNode(item);
            const prevItem = itemIdx > 0 ? activeTimeline[itemIdx - 1] : null;
            const transitRouteUrl = item.transitFromPrev
              ? buildTransitRouteUrl(prevItem, item, dayObj, city)
              : "";
            return `
              ${
                item.transitFromPrev
                  ? `<div data-tl-transit="${itemIdx}" class="relative z-[1] pl-10 py-0.5"><span class="absolute left-[12px] top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-slate-300 border border-white"></span><a href="${transitRouteUrl}" target="_blank" rel="noopener" title="在 Google Maps 打开本段路线" class="tl-transit-pill inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700 bg-slate-100/90 hover:bg-sky-50 border border-slate-200/80 hover:border-sky-300 rounded-full px-2.5 py-0.5 leading-tight transition"><span>${formatTransitTextHtml(item.transitFromPrev)}</span><span class="text-[9px] text-sky-600 font-semibold shrink-0">🗺️↗</span></a></div>`
                  : ""
              }
              <div data-tl-node="${itemIdx}" class="relative z-[1] pl-10 pb-1">
                <div class="tl-node-icon absolute left-0 top-0.5 w-8 h-8 rounded-full ${t.bg} flex items-center justify-center border-2 border-white shadow-sm">
                  <i data-lucide="${t.icon}" class="w-4 h-4"></i>
                </div>
                <div class="tl-node-body">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-xs font-bold text-[#1b365d]">${escapeHtml(item.time)}</span>
                    ${renderTagBadge(item.tag, item.isHard)}
                    ${renderRiskBadge(item.riskLevel)}
                    ${renderCashOnlyBadge(item.cashOnly)}
                    ${renderTransitPayBadge(item.transitPay)}
                  </div>
                  ${
                    item.aiMealDetail
                      ? `<button type="button" onclick="openSavedMealDetail('${dayObj.date}', ${itemIdx})" class="text-left inline-flex items-center gap-1.5 mt-0.5 text-[15px] font-bold text-slate-900 hover:text-orange-700 leading-snug transition"><span>${escapeHtml(item.title)}</span><span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">详情</span></button>`
                      : item.walkFoodGuide
                      ? `<button type="button" onclick="openWalkFoodGuide('${dayObj.date}', ${itemIdx})" class="text-left inline-flex items-center gap-1.5 mt-0.5 text-[15px] font-bold text-slate-900 hover:text-amber-700 leading-snug transition"><span>${escapeHtml(item.title)}</span><span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">🍡 逛吃攻略</span></button>`
                      : `<div class="inline-flex items-center gap-1.5 mt-0.5 text-[15px] font-bold text-slate-900 leading-snug"><span>${escapeHtml(item.title)}</span></div>`
                  }
                  ${
                    Array.isArray(item.alternatives) && item.alternatives.length >= 2
                      ? `<div class="mt-1.5 inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200 flex-wrap">
                          <span class="text-[10px] font-bold text-slate-500 px-1.5">🔀 切换方案</span>
                          ${item.alternatives
                            .map((alt, altIdx) => {
                              const active = (item._activeAltIdx || 0) === altIdx;
                              return `<button type="button" onclick="selectTimelineAlternative('${dayObj.date}', ${itemIdx}, ${altIdx})" class="text-[11px] font-bold px-2 py-0.5 rounded-md transition ${
                                active
                                  ? "bg-indigo-600 text-white shadow-sm"
                                  : "bg-white text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 border border-slate-200"
                              }">${escapeHtml(alt.label || `方案 ${altIdx + 1}`)}</button>`;
                            })
                            .join("")}
                        </div>`
                      : ""
                  }
                  <p class="text-xs text-slate-600 mt-0.5 leading-relaxed">${escapeHtml(item.detail)}</p>
                  ${renderRiskNoteHtml(item)}
                  <div class="mt-1.5 flex items-center gap-1.5 flex-wrap">
                    ${renderMapButtons(item, city)}
                    ${renderBookingButton(item)}
                    ${
                      item.walkFoodGuide && Array.isArray(item.walkFoodGuide.stops) && item.walkFoodGuide.stops.length
                        ? `<button type="button" onclick="openWalkFoodGuide('${dayObj.date}', ${itemIdx})" class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition">🍡 逛吃攻略 (${item.walkFoodGuide.stops.length}处)</button>`
                        : ""
                    }
                    ${
                      showMealBtn
                        ? `<button type="button" onclick="openMealModal('${dayObj.date}', ${itemIdx})" class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 transition">🍽️ AI 推荐餐厅</button>`
                        : ""
                    }
                  </div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>

      ${
        dayObj.nearby && dayObj.nearby.length
          ? `<div class="mt-4 pt-3 border-t border-slate-100"><div class="text-[11px] font-semibold text-slate-500 mb-1.5">✨ 顺路推荐 / 周边补给</div><div class="flex flex-wrap gap-1.5">${dayObj.nearby.map((n) => `<span class="text-[11px] bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">${escapeHtml(n)}</span>`).join("")}</div></div>`
          : ""
      }
    </section>

    ${
      tomorrowObj
        ? `
          <section class="bg-slate-800 text-white rounded-2xl p-4 shadow-md">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="text-xs font-bold text-sky-300 uppercase tracking-wider">明日预览 · ${tomorrowObj.date} ${tomorrowObj.weekday}</div>
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" onclick="runAiTomorrowNotes('${tomorrowObj.date}')" ${state.aiTomorrowNotesLoading[tomorrowObj.date] ? "disabled" : ""} class="text-[10px] font-bold bg-indigo-500/90 hover:bg-indigo-400 text-white px-2.5 py-1 rounded-lg transition disabled:opacity-60">
                  ${state.aiTomorrowNotesLoading[tomorrowObj.date] ? "更新中..." : "✨ AI 更新明日提醒"}
                </button>
                <button onclick="selectDate('${tomorrowObj.date}')" class="text-[11px] bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-lg font-medium transition">
                  切到明天 →
                </button>
              </div>
            </div>
            <div class="text-base font-bold mt-1 flex items-center gap-2 flex-wrap">
              <span>${tomorrowObj.title}</span>
              ${tomorrowObj.friend ? '<span class="text-[10px] bg-amber-400 text-slate-900 px-2 py-0.5 rounded-full">共同行程</span>' : ""}
              ${tomorrowObj.tentative ? '<span class="text-[10px] bg-violet-400 text-slate-900 px-2 py-0.5 rounded-full">暂定</span>' : ""}
            </div>
            <div class="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">建议起床 / 出发</div>
                <div class="font-semibold mt-0.5">${tomorrowObj.departTime}</div>
              </div>
              <div id="tomorrow-weather-box" class="bg-white/10 rounded-xl p-2.5">
                <div class="text-slate-300 text-[10px]">${(CITIES[tomorrowObj.cityKey] || CITIES.Tokyo).name} 明日天气</div>
                <div class="font-semibold mt-0.5">加载中...</div>
              </div>
            </div>
            <div class="mt-2.5 text-xs text-slate-200 leading-relaxed bg-white/5 rounded-xl p-2.5 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold text-amber-300">${IS_FRIEND_APP ? "明日专属准备提示" : "明日提示"}</span>
                ${state.aiTomorrowNotes[tomorrowObj.date]?.text ? `<button type="button" onclick="resetAiTomorrowNotes('${tomorrowObj.date}')" class="text-[10px] text-slate-300 hover:text-white px-1.5 py-0.5 rounded bg-white/10">↺ 恢复预设</button>` : ""}
              </div>
              ${
                state.aiTomorrowNotesLoading[tomorrowObj.date]
                  ? `<div class="text-[11px] text-sky-200">⏳ 正在结合明日天气、交通与防滑装备需求生成准备清单...</div>`
                  : state.aiTomorrowNotes[tomorrowObj.date]?.error
                  ? `<div class="text-[11px] text-rose-300">⚠️ ${escapeHtml(state.aiTomorrowNotes[tomorrowObj.date].error)}</div><div>${tomorrowObj.notes}</div>`
                  : state.aiTomorrowNotes[tomorrowObj.date]?.text
                  ? `<div class="text-[11px] text-slate-100 bg-white/10 border border-white/15 rounded-lg p-2 space-y-1"><div class="flex items-center justify-between text-[10px] font-bold text-sky-300"><span>✨ ${IS_FRIEND_APP ? "AI 今晚打包 & 明日专属防滑提醒（仅本人可见）" : "AI 今晚准备 & 明日提醒"}</span><span class="font-normal text-slate-300">${state.aiTomorrowNotes[tomorrowObj.date].updatedAt || ""}</span></div><div class="leading-relaxed">${formatAiText(state.aiTomorrowNotes[tomorrowObj.date].text)}</div></div><details class="text-[10px] text-slate-300"><summary class="cursor-pointer select-none">查看预设原始提示</summary><div class="mt-1 text-slate-200">${tomorrowObj.notes}</div></details>`
                  : `<div>${tomorrowObj.notes}</div>`
              }
            </div>
          </section>
        `
        : `<section class="bg-slate-800 text-white rounded-2xl p-4 text-center"><div class="text-sm font-bold">🎉 旅程圆满收官！</div><p class="text-xs text-slate-300 mt-1">${farewellText}</p></section>`
    }

    ${renderKmlExportCard()}
  `;

  getWeatherForCityDate(dayObj.cityKey, dayObj.date).then((w) => {
    const box = document.getElementById("today-weather-box");
    if (box) {
      box.innerHTML = `
        <div class="flex items-center gap-2.5">
          <span class="text-2xl">${w.icon}</span>
          <div>
            <div class="text-xs font-bold text-slate-900">${city.name} · ${w.desc}</div>
            <div class="text-[11px] text-slate-600">风速 ${w.wind} km/h · 降雪参考 ${w.snow} cm/月日均</div>
          </div>
        </div>
        <div class="text-right">
          <div class="text-sm font-bold text-[#1b365d]">${w.min}° / ${w.max}°C</div>
          <div class="text-[10px] ${w.source === "live" ? "text-emerald-600 font-semibold" : "text-slate-400"}">
            ${w.source === "live" ? "Open-Meteo 预报" : "2月历史气候参考"}
          </div>
        </div>
      `;
    }
  });

  if (tomorrowObj) {
    getWeatherForCityDate(tomorrowObj.cityKey, tomorrowObj.date).then((w) => {
      const tbox = document.getElementById("tomorrow-weather-box");
      if (tbox) {
        tbox.innerHTML = `
          <div class="text-slate-300 text-[10px]">${(CITIES[tomorrowObj.cityKey] || CITIES.Tokyo).name} 明日天气</div>
          <div class="font-semibold mt-0.5">${w.icon} ${w.min}°~${w.max}°C · ${w.desc}</div>
        `;
      }
    });
  }

  renderDeadlineAdvisor(matchingDeadlines);
  if (DRIFT_ICE_DATES.includes(dayObj.date)) {
    updateDriftIceSlots();
    if (!state.driftIceWeather && !state.driftIceLoading) fetchDriftIceWeather(false);
  }
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => updateTimelineNowIndicator());
  } else {
    updateTimelineNowIndicator();
  }
}

function renderAiDeadlineBox(aiData) {
  if (!aiData) return "";
  if (aiData.error) {
    return `<div class="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">⚠️ AI 请求失败：${escapeHtml(aiData.error)}</div>`;
  }
  if (aiData.text) {
    return `
      <div class="mt-2 p-3 rounded-xl bg-indigo-50/90 border border-indigo-200 text-xs text-slate-800 space-y-1">
        <div class="flex items-center justify-between text-[11px] font-bold text-indigo-900">
          <span>✨ Gemini AI 退订/调整建议</span>
          <span class="font-normal text-indigo-500">${aiData.updatedAt ? "上次更新 " + escapeHtml(aiData.updatedAt) : ""}</span>
        </div>
        <div class="leading-relaxed">${formatAiText(aiData.text)}</div>
      </div>
    `;
  }
  return "";
}

function refreshDeadlineAdvisorUi() {
  if (IS_FRIEND_APP) return;
  if (state.activeTab === "bookings") {
    renderBookingsDeadlineChecker();
  } else if (state.activeTab === "itinerary") {
    renderDeadlineAdvisor(HOTELS.filter((h) => h.cancelDeadline === state.selectedDate));
  }
}

async function renderBookingsDeadlineChecker() {
  const slot = document.getElementById("bookings-deadline-advisor-slot");
  if (!slot) return;
  if (IS_FRIEND_APP) {
    slot.innerHTML = "";
    slot.classList.add("hidden");
    return;
  }
  const allDeadlines = [...new Set(HOTELS.filter((h) => h.cancelDeadline).map((h) => h.cancelDeadline))].sort();
  if (allDeadlines.length === 0) {
    slot.innerHTML = "";
    slot.classList.add("hidden");
    return;
  }
  slot.classList.remove("hidden");
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (!state.selectedDeadlineCheck || !allDeadlines.includes(state.selectedDeadlineCheck)) {
    state.selectedDeadlineCheck = allDeadlines.find((dl) => dl >= todayStr) || allDeadlines[0];
  }
  const activeDl = state.selectedDeadlineCheck;
  const aiData = state.aiDeadlineCache[activeDl];
  slot.innerHTML = `
    <div class="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
      <div class="flex items-center justify-between gap-2">
        <div class="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <i data-lucide="shield-alert" class="w-4 h-4 text-rose-500"></i>
          <span>酒店最晚退订日天气检查器</span>
        </div>
        <select onchange="state.selectedDeadlineCheck=this.value; renderBookingsDeadlineChecker();" class="text-[11px] bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-slate-700">
          ${allDeadlines.map((dl) => `<option value="${dl}" ${activeDl === dl ? "selected" : ""}>截止 ${dl}</option>`).join("")}
        </select>
      </div>
      <div id="bookings-deadline-preview-result" class="mt-2 text-xs text-slate-600">正在分析天气与退订建议...</div>
      <div class="mt-2.5 flex items-center justify-between gap-2">
        <button type="button" onclick="runAiDeadlineAdvice('${activeDl}')" ${state.aiDeadlineLoading ? "disabled" : ""} class="w-full text-xs font-semibold bg-gradient-to-r from-[#1b365d] to-indigo-700 text-white py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition disabled:opacity-60">
          <span>${state.aiDeadlineLoading ? "⏳ Gemini 正在分析天气与行程..." : "✨ AI 生成调整建议"}</span>
        </button>
      </div>
      ${renderAiDeadlineBox(aiData)}
    </div>
  `;
  if (window.lucide) lucide.createIcons();
  const targets = HOTELS.filter((h) => h.cancelDeadline === activeDl);
  if (targets.length) {
    const cards = await Promise.all(
      targets.map(async (h) => {
        const w = await getWeatherForCityDate(h.cityKey, h.checkIn);
        const ev = evaluateCancellationRisk(h, w);
        return `
          <div class="p-2.5 rounded-xl border ${ev.level === "action" ? "bg-rose-50 border-rose-300 text-rose-900" : ev.level === "warn" ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-emerald-50 border-emerald-200 text-emerald-900"} mt-1.5">
            <div class="flex items-center justify-between gap-2">
              <div class="font-bold text-xs">${h.city} · ${h.name.split(" (")[0]} (入住 ${h.checkIn})</div>
              <span class="text-[11px] font-bold shrink-0">${w.icon} ${w.min}°~${w.max}°C</span>
            </div>
            <div class="font-semibold text-[11px] mt-0.5">${ev.headline}</div>
            <p class="text-[11px] mt-1 leading-relaxed opacity-90">${ev.advice}</p>
          </div>
        `;
      })
    );
    const prevEl = document.getElementById("bookings-deadline-preview-result");
    if (prevEl) prevEl.innerHTML = cards.join("");
  }
}

async function renderDeadlineAdvisor(matchingDeadlines) {
  const slot = document.getElementById("deadline-advisor-slot");
  if (!slot) return;
  if (IS_FRIEND_APP || !Array.isArray(matchingDeadlines) || matchingDeadlines.length === 0) {
    slot.innerHTML = "";
    slot.classList.add("hidden");
    return;
  }
  slot.classList.remove("hidden");
  const activeDl = state.selectedDate;
  const aiData = state.aiDeadlineCache[activeDl];
  const cards = await Promise.all(
    matchingDeadlines.map(async (h) => {
      const w = await getWeatherForCityDate(h.cityKey, h.checkIn);
      const ev = evaluateCancellationRisk(h, w);
      return `
        <div class="rounded-2xl p-3.5 border-2 ${ev.level === "action" ? "bg-rose-50 border-rose-400 text-rose-950" : "bg-amber-50 border-amber-400 text-amber-950"} shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-600 text-white">⏰ 今日为酒店最晚可退日 (${h.cancelDeadline})</span>
            <span class="text-xs font-bold">${w.icon} ${w.min}°~${w.max}°C</span>
          </div>
          <div class="text-sm font-bold mt-2">${h.city} · ${h.name}</div>
          <div class="text-xs font-bold mt-1">${ev.headline}</div>
          <p class="text-xs mt-1 leading-relaxed">${ev.advice}</p>
        </div>
      `;
    })
  );
  slot.innerHTML = `
    <div class="space-y-2">
      ${cards.join("")}
      <button type="button" onclick="runAiDeadlineAdvice('${activeDl}')" ${state.aiDeadlineLoading ? "disabled" : ""} class="w-full text-xs font-semibold bg-gradient-to-r from-[#1b365d] to-indigo-700 text-white py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition disabled:opacity-60">
        <span>${state.aiDeadlineLoading ? "⏳ Gemini 正在分析天气与行程..." : "✨ AI 生成调整建议"}</span>
      </button>
      ${renderAiDeadlineBox(aiData)}
    </div>
  `;
}

function renderFlightSummaryCard() {
  if (IS_FRIEND_APP) {
    return `
      <section class="bg-gradient-to-br from-sky-50 to-indigo-50 rounded-2xl p-3.5 shadow-sm border border-sky-200">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-bold text-[#1b365d]">✈️ 你的往返航班 &amp; 东京中转</h3>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-sky-800 border border-sky-200">行李均免费</span>
        </div>
        <div class="mt-2 space-y-1.5 text-[11px] text-slate-700">
          <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-sky-100">
            <div class="font-bold text-slate-900">国泰航空 CX979 + CX524 · 2027-02-10 (周三) → 02-11 (周四)</div>
            <div>厦门 T3 20:40 → 香港 T1 22:25（转机 3h）→ 01:25 起飞 → 成田 NRT T2 06:30+1（含 23kg 托运）</div>
          </div>
          <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-sky-100">
            <div class="font-bold text-slate-900">AIR DO ADO59 · 2027-02-11 (周四) · 直航</div>
            <div>羽田 HND T2 14:40 → 函馆 HKD 16:00（跨机场中转 8h10m · 往返 CNY 1,135）</div>
          </div>
          <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-indigo-100">
            <div class="font-bold text-slate-900">AIR DO ADO80 · 2027-02-24 (周三) · 直航</div>
            <div>女满别 MMB 19:05 → 羽田 HND T2 21:00 · 乘 21:43 快特 / 21:48 急行直达成田 T2 宿 9h（延误超 21:55 改宿羽田/品川/日暮里）</div>
          </div>
          <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-indigo-100">
            <div class="font-bold text-slate-900">国泰航空 CX509 + CX990 · 2027-02-25 (周四)</div>
            <div>成田 NRT T2 08:50 → 香港 T1 13:25（转机 4h20m）→ 福州 FOC 19:30（宿 T2 内 9h 胶囊，步行 3–5 分钟直达值机）</div>
          </div>
        </div>
      </section>
    `;
  }
  return `
    <section class="bg-gradient-to-br from-sky-50 to-indigo-50 rounded-2xl p-3.5 shadow-sm border border-sky-200">
      <div class="flex items-center justify-between">
        <h3 class="text-xs font-bold text-[#1b365d]">✈️ 往返国际航班 &amp; 旧金山中转</h3>
        <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white text-sky-800 border border-sky-200">SFO 转机 11h19m</span>
      </div>
      <div class="mt-2 space-y-1.5 text-[11px] text-slate-700">
        <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-sky-100">
          <div class="font-bold text-slate-900">AC 572 · 2027-02-05 (周五) · 座位 01A</div>
          <div>YVR 21:35 PT → SFO 23:01 PT</div>
        </div>
        <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-rose-100">
          <div class="font-bold text-slate-900">🏨 DoubleTree by Hilton San Francisco-Airport</div>
          <div>02/05–02/06 (1晚) · <b>$153.58 USD</b> · 24h免费班车(每15分)</div>
          <div class="text-rose-600 font-semibold">免费取消截止：2027-01-31 23:59</div>
        </div>
        <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-sky-100">
          <div class="font-bold text-slate-900">UA 875 · 2027-02-06 (周六) · 座位 01L</div>
          <div>SFO 10:20 PT → HND 2027-02-07 14:50 JST</div>
        </div>
        <div class="bg-white/85 rounded-xl px-2.5 py-1.5 border border-indigo-100">
          <div class="font-bold text-slate-900">ZG 022 (ZIPAIR) · 2027-02-28 (周日) · STANDARD</div>
          <div>NRT 第1航站楼 16:00 JST → YVR 2027-02-28 08:40 PT</div>
          <div class="text-slate-500">手提7kg(2件) · 托运付费(≤30kg) · 不含餐食 · 15:00截止值机</div>
        </div>
      </div>
    </section>
  `;
}

function escapeXml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function generateTripKml() {
  const docTitle = IS_FRIEND_APP
    ? "2027冬·北海道行程地图（小姜专属版）"
    : "2027冬·东京北海道行程地图";

  const ROUTE_COLORS = [
    "cc2563eb",
    "cc059669",
    "cc0284c7",
    "ccd97706",
    "cc9333ea",
    "ccdc2626",
    "cc0d9488",
    "ccdb2777",
  ];

  const NATIVE_ICONS = [
    { id: "icon-1602-9C27B0", abgr: "ffb0279c" }, // hotel bed (purple)
    { id: "icon-1504-0288D1", abgr: "ffd18802" }, // airport (blue)
    { id: "icon-1716-0288D1", abgr: "ffd18802" }, // train station (blue)
    { id: "icon-1532-0288D1", abgr: "ffd18802" }, // bus terminal (blue)
    { id: "icon-1577-F57C00", abgr: "ff007cf5" }, // restaurant (orange)
    { id: "icon-1534-FBC02D", abgr: "ff2dc0fb" }, // cafe / snack (amber)
    { id: "icon-1729-0097A7", abgr: "ffa79700" }, // scenic sight / vista (teal)
    { id: "icon-1502-757575", abgr: "ff757575" }, // backup (gray star)
  ];

  const stylesXml = `
    ${NATIVE_ICONS.map(
      (ic) => `
    <Style id="${ic.id}">
      <IconStyle>
        <color>${ic.abgr}</color>
        <scale>1</scale>
        <Icon><href>https://www.gstatic.com/mapspro/images/stock/503-wht-blank_maps.png</href></Icon>
      </IconStyle>
    </Style>`
    ).join("")}
    ${ROUTE_COLORS.map(
      (c, i) => `
    <Style id="style-route-${i}">
      <LineStyle><color>${c}</color><width>3.5</width></LineStyle>
    </Style>`
    ).join("")}
  `;

  const folders = {
    hotels: [],
    transit: [],
    meals: [],
    snacks: [],
    sights: [],
    backups: [],
    routes: [],
  };

  const transitMap = new Map();
  const seenCoords = new Set();
  const coordKey = (lat, lng, bucket) => `${bucket}:${lat.toFixed(4)},${lng.toFixed(4)}`;

  const makePointPm = (name, lat, lng, styleId, descLines, placeQuery) => {
    const queryStr = String(placeQuery || name || "").replace(/^【[^】]+】/, "").trim();
    const gmapsUrl = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(queryStr);
    const fullLines = [...(descLines || []).filter(Boolean), `📍 Google Maps 地点详情：${gmapsUrl}`];
    const desc = fullLines.join("\n");
    return `
      <Placemark>
        <name>${escapeXml(name)}</name>
        <address>${escapeXml(queryStr)}</address>
        <description>${escapeXml(desc)}</description>
        <styleUrl>#${styleId}</styleUrl>
        <ExtendedData>
          <Data name="地点检索名"><value>${escapeXml(queryStr)}</value></Data>
          <Data name="Google Maps 详情"><value>${escapeXml(gmapsUrl)}</value></Data>
        </ExtendedData>
        <Point><coordinates>${lng.toFixed(6)},${lat.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
  };

  // 1. Hotels
  (HOTELS || []).forEach((h) => {
    if (typeof h.lat !== "number" || typeof h.lng !== "number") return;
    const isPending = /待定|自订/.test(h.name || "");
    const title = isPending ? `【备选/待定】${h.name}` : h.name;
    const stayStr = h.checkIn && h.checkOut ? `${h.checkIn} ~ ${h.checkOut}` : h.checkIn || "";
    const lines = [
      `类别：住宿酒店`,
      stayStr ? `入住退房：${stayStr}` : "",
      h.city ? `城市：${h.city}` : "",
      h.cad != null ? `费用：$${Number(h.cad).toFixed(2)} CAD` : h.usd != null ? `费用：$${Number(h.usd).toFixed(2)} USD` : "",
      !IS_FRIEND_APP && h.cancelDeadline ? `最晚免费退订日：${h.cancelDeadline}` : "",
      h.note ? `备注：${h.note}` : "",
    ];
    const hotelQuery = h.mapsQuery || `${h.name} ${h.city || ""}`.trim();
    folders.hotels.push(makePointPm(title, h.lat, h.lng, "icon-1602-9C27B0", lines, hotelQuery));
    seenCoords.add(coordKey(h.lat, h.lng, "hotel"));
  });

  const isFlightItem = (it) => {
    const t = it.title || "";
    return /AIR DO|ADO\d+|ZIPAIR|ZG\s*022|国泰|飞往|飞返|起飞|航班|跨洋/.test(t);
  };

  const isTransitItem = (it) => {
    const t = `${it.title || ""} ${it.mapsQuery || ""}`;
    if (/ロープウェイ|缆车/.test(t)) return false;
    return /JR|特急|巴士|空港|机场|駅|バスターミナル|AIR DO|ZIPAIR|国泰|Skyliner|飞往|飞返|返程|抵达|退房前往/.test(t);
  };

  const isHotelCheckinItem = (it) => {
    const t = it.title || "";
    return /入住|存行李|寄存行李|办理入住/.test(t) && !it.aiMealDetail && !it.walkFoodGuide;
  };

  const isHotelMealItem = (it) => {
    if (it.aiMealDetail) return false;
    const t = it.title || "";
    if (/自助晚餐|自助早餐|酒店.*晚餐|酒店.*早餐|皇宫.*晚餐|滝本馆.*晚餐/.test(t)) return true;
    if (typeof it.lat === "number" && typeof it.lng === "number") {
      return (HOTELS || []).some(
        (h) =>
          typeof h.lat === "number" &&
          Math.abs(h.lat - it.lat) < 0.001 &&
          Math.abs(h.lng - it.lng) < 0.001
      );
    }
    return false;
  };

  const isBackupItem = (it) => {
    const t = `${it.tag || ""} ${it.title || ""}`;
    if (/（备选[：:]|\(备选[：:]/.test(it.title || "")) return false;
    return /备选|弹性可选|弹性\s*·/.test(t);
  };

  const haversineKm = (lat1, lng1, lat2, lng2) => {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const findStartHotel = (dateStr) =>
    (HOTELS || []).find(
      (h) =>
        typeof h.lat === "number" &&
        typeof h.lng === "number" &&
        h.checkIn &&
        h.checkOut &&
        h.checkIn < dateStr &&
        h.checkOut >= dateStr
    );

  const findEndHotel = (dateStr) =>
    (HOTELS || []).find(
      (h) =>
        typeof h.lat === "number" &&
        typeof h.lng === "number" &&
        h.checkIn &&
        h.checkOut &&
        h.checkIn <= dateStr &&
        h.checkOut > dateStr
    );

  // 2. Days in chronological order
  (DAYS || []).forEach((dayObj, dayIdx) => {
    const dateLabel = dayObj.date.slice(5).replace("-", "/");
    const tl = getEffectiveTimelineInfo(dayObj.date).timeline || [];
    const daySegments = [];
    let curSeg = { pts: [], names: [] };

    const breakSegment = () => {
      if (curSeg.pts.length >= 2) daySegments.push(curSeg);
      curSeg = { pts: [], names: [] };
    };

    const addRoutePoint = (lat, lng, label) => {
      if (typeof lat !== "number" || typeof lng !== "number") return;
      if (lat < 24 || lat > 46 || lng < 122 || lng > 146) return;
      const last = curSeg.pts[curSeg.pts.length - 1];
      if (last) {
        if (Math.abs(last[0] - lat) < 0.0002 && Math.abs(last[1] - lng) < 0.0002) return;
        // Safety break only for air-flight distances (>350 km); keep all ground inter-city JR/bus routes connected
        if (haversineKm(last[0], last[1], lat, lng) > 350) {
          breakSegment();
        }
      }
      curSeg.pts.push([lat, lng]);
      curSeg.names.push(label);
    };

    // Start daily route from the previous night's hotel (if in Japan)
    const startHotel = findStartHotel(dayObj.date);
    if (startHotel) {
      addRoutePoint(startHotel.lat, startHotel.lng, `出发酒店：${startHotel.name}`);
    }

    tl.forEach((it) => {
      const hasGeo = typeof it.lat === "number" && typeof it.lng === "number";
      const timePrefix = `${dateLabel} ${it.time || ""}`.trim();

      if (it.walkFoodGuide && Array.isArray(it.walkFoodGuide.stops)) {
        const g = it.walkFoodGuide;
        g.stops.forEach((s) => {
          if (typeof s.lat !== "number" || typeof s.lng !== "number") return;
          const isBk = !!s.isBackup;
          const isSight = !!s.isSight;
          const lines = [
            `日期：${timePrefix}（${g.title || it.title}）`,
            `类别：${isBk ? (isSight ? "备选景点" : "备选小吃/店铺") : isSight ? "景点/体验" : "推荐逛吃美食"}`,
            s.openHours ? `营业时间：${s.openHours}` : "",
            s.cashOnly ? `💴 支付提示：仅限现金（现金Only）` : "",
            s.whatToOrder ? `${isSight ? "看什么/怎么玩" : "点什么/逛什么"}：${s.whatToOrder}` : "",
            s.note ? `备注：${s.note}` : "",
          ];
          const q = s.mapsQuery || s.name;
          if (isBk) {
            const k = coordKey(s.lat, s.lng, "backup");
            if (!seenCoords.has(k)) {
              seenCoords.add(k);
              const prefix = isSight ? "【备选·景点】" : "【备选·小吃】";
              folders.backups.push(makePointPm(`${prefix}${s.name}`, s.lat, s.lng, "icon-1502-757575", lines, q));
            }
          } else {
            addRoutePoint(s.lat, s.lng, s.name);
            if (isSight) {
              const k = coordKey(s.lat, s.lng, "sight");
              if (!seenCoords.has(k)) {
                seenCoords.add(k);
                folders.sights.push(makePointPm(s.name, s.lat, s.lng, "icon-1729-0097A7", lines, q));
              }
            } else {
              const k = coordKey(s.lat, s.lng, "snack");
              if (!seenCoords.has(k)) {
                seenCoords.add(k);
                folders.snacks.push(makePointPm(s.name, s.lat, s.lng, "icon-1534-FBC02D", lines, q));
              }
            }
          }
        });
        return;
      }

      if (!hasGeo) return;
      if (/机上餐食|打包行李/.test(it.title || "")) return;

      if (isHotelCheckinItem(it)) {
        addRoutePoint(it.lat, it.lng, it.title);
        return;
      }

      if (isTransitItem(it) && !it.aiMealDetail) {
        const stName = (it.mapsQuery || it.title || "").trim();
        const isAirport = /空港|机场|Airport/i.test(stName);
        const isBus = /バス|巴士/.test(stName);
        const isOtherPersonNote = !IS_FRIEND_APP && /^【朋友】/.test(it.title || "");
        if (!isOtherPersonNote) {
          if (isFlightItem(it)) {
            // Flights never draw sky lines:
            // - If coords are near previous point (<=120 km), it's the departure airport: connect ground leg to airport, then break.
            // - If coords are far (>120 km), it's the arrival airport: break first, then start post-flight ground leg from arrival airport.
            const last = curSeg.pts[curSeg.pts.length - 1];
            if (last && haversineKm(last[0], last[1], it.lat, it.lng) <= 120) {
              addRoutePoint(it.lat, it.lng, stName);
              breakSegment();
            } else {
              breakSegment();
              addRoutePoint(it.lat, it.lng, stName);
            }
          } else {
            // Ground transit (JR, buses, Skyliner) stays connected in the daily route
            addRoutePoint(it.lat, it.lng, stName);
          }
        }
        const key = `${it.lat.toFixed(3)},${it.lng.toFixed(3)}`;
        if (!transitMap.has(key)) {
          transitMap.set(key, {
            name: stName,
            lat: it.lat,
            lng: it.lng,
            isAirport,
            isBus,
            entries: [],
          });
        }
        transitMap.get(key).entries.push(`${timePrefix} · ${it.title}${it.cashOnly ? " [💴 现金Only]" : ""}${it.note ? `（${it.note}）` : ""}`);
        return;
      }

      if (it.aiMealDetail || isMealNode(it)) {
        // Skip pinning hotel breakfasts/dinners so they don't overlap the hotel pin
        if (isHotelMealItem(it)) {
          addRoutePoint(it.lat, it.lng, it.title);
          return;
        }
        const d = it.aiMealDetail;
        const isSnackStandalone =
          /Soft Cream|冰激凌|冰淇淋|咖啡|帕菲|茶屋/.test(it.title || "") && !/午餐|晚餐/.test(it.title || "");
        const isBk = isBackupItem(it);
        const name = d?.name || it.title;
        const q = d?.mapsQuery || it.mapsQuery || name;
        const lines = [
          `日期时段：${timePrefix}`,
          it.cashOnly ? `💴 支付提示：仅限现金（现金Only）` : "",
          d?.cuisine ? `菜系：${d.cuisine}` : "",
          d?.googleRating ? `评分：⭐ ${d.googleRating}${d.reviewCount ? ` (${d.reviewCount})` : ""}` : "",
          d?.pricePerPerson ? `人均：${d.pricePerPerson}` : "",
          d?.signatureDishes?.length ? `特色菜：${d.signatureDishes.join(" / ")}` : "",
          d?.recommendedOrder ? `推荐点餐：${d.recommendedOrder}` : "",
          d?.bookingNote ? `预约/排队：${d.bookingNote}` : "",
          d?.bookingUrl || it.bookingUrl ? `在线预约：${d?.bookingUrl || it.bookingUrl}` : "",
          it.note ? `备注：${it.note}` : "",
        ];
        if (!isBk) addRoutePoint(it.lat, it.lng, name);
        if (isBk) {
          const k = coordKey(it.lat, it.lng, "backup");
          if (!seenCoords.has(k)) {
            seenCoords.add(k);
            folders.backups.push(makePointPm(`【备选·餐厅】${name}`, it.lat, it.lng, "icon-1502-757575", lines, q));
          }
        } else if (isSnackStandalone) {
          const k = coordKey(it.lat, it.lng, "snack");
          if (!seenCoords.has(k)) {
            seenCoords.add(k);
            folders.snacks.push(makePointPm(name, it.lat, it.lng, "icon-1534-FBC02D", lines, q));
          }
        } else {
          const k = coordKey(it.lat, it.lng, "meal");
          if (!seenCoords.has(k)) {
            seenCoords.add(k);
            folders.meals.push(makePointPm(name, it.lat, it.lng, "icon-1577-F57C00", lines, q));
          }
        }
        return;
      }

      const isBk = isBackupItem(it);
      const q = it.mapsQuery || (it.mapsLocations && it.mapsLocations[0]?.query) || it.title;
      const lines = [
        `日期时段：${timePrefix}`,
        it.tag ? `状态/门票：${it.tag}` : "",
        it.cashOnly ? `💴 支付提示：仅限现金（现金Only）` : "",
        it.riskNote ? `⚠️ 风险提示：${it.riskNote}` : "",
        it.note ? `备注：${it.note}` : "",
        it.bookingUrl ? `预约链接：${it.bookingUrl}` : "",
      ];
      if (isBk) {
        const k = coordKey(it.lat, it.lng, "backup");
        if (!seenCoords.has(k)) {
          seenCoords.add(k);
          folders.backups.push(makePointPm(`【备选·景点】${it.title}`, it.lat, it.lng, "icon-1502-757575", lines, q));
        }
      } else {
        addRoutePoint(it.lat, it.lng, it.title);
        const k = coordKey(it.lat, it.lng, "sight");
        if (!seenCoords.has(k)) {
          seenCoords.add(k);
          folders.sights.push(makePointPm(it.title, it.lat, it.lng, "icon-1729-0097A7", lines, q));
        }
      }
    });

    // End daily route at tonight's hotel (if in Japan)
    const endHotel = findEndHotel(dayObj.date);
    if (endHotel) {
      addRoutePoint(endHotel.lat, endHotel.lng, `住宿酒店：${endHotel.name}`);
    }

    breakSegment();

    daySegments.forEach((seg, segIdx) => {
      const styleId = `style-route-${dayIdx % ROUTE_COLORS.length}`;
      const coordsStr = seg.pts.map(([la, ln]) => `${ln.toFixed(6)},${la.toFixed(6)},0`).join(" ");
      const routeTitle =
        daySegments.length === 1
          ? `${dateLabel} 路线 · ${dayObj.title}`
          : `${dateLabel} 路线 (${segIdx + 1}/${daySegments.length}) · ${seg.names[0]} → ${seg.names[seg.names.length - 1]}`;
      const routeDesc = `${dayObj.date} ${dayObj.title}\n顺序：\n${seg.names
        .map((n, idx) => `${idx + 1}. ${n}`)
        .join("\n")}`;
      folders.routes.push(`
      <Placemark>
        <name>${escapeXml(routeTitle)}</name>
        <description>${escapeXml(routeDesc)}</description>
        <styleUrl>#${styleId}</styleUrl>
        <LineString>
          <tessellate>1</tessellate>
          <coordinates>${coordsStr}</coordinates>
        </LineString>
      </Placemark>`);
    });
  });

  transitMap.forEach((st) => {
    const stStyle = st.isAirport
      ? "icon-1504-0288D1"
      : st.isBus
      ? "icon-1532-0288D1"
      : "icon-1716-0288D1";
    folders.transit.push(
      makePointPm(
        st.name,
        st.lat,
        st.lng,
        stStyle,
        [`类别：${st.isAirport ? "机场" : st.isBus ? "巴士总站" : "铁路 / 地铁站"}`, ...st.entries],
        st.name
      )
    );
  });

  const makeFolder = (name, items) =>
    items.length
      ? `
    <Folder>
      <name>${escapeXml(name)}</name>${items.join("")}
    </Folder>`
      : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(docTitle)}</name>
    <description>${escapeXml("按类别分层（酒店/车站机场/正餐/逛吃/景点/备选）+ 每日行程路线（酒店起止，含 JR/巴士等地面跨城连线，不含飞行航线；酒店早晚餐不重复打点）。导入 Google My Maps (mymaps.google.com) 后即可在手机 Google Maps App 的「已保存 → 地图」中直接查看和导航。")}</description>
    ${stylesXml}
    ${makeFolder("🏨 住宿酒店", folders.hotels)}
    ${makeFolder("🚉 车站与机场", folders.transit)}
    ${makeFolder("🍽️ 预设正餐餐厅", folders.meals)}
    ${makeFolder("🍡 逛吃美食与小吃", folders.snacks)}
    ${makeFolder("🏛️ 景点与体验", folders.sights)}
    ${makeFolder("🔘 备选（景点 / 小吃 / 餐厅）", folders.backups)}
    ${makeFolder("🗺️ 每日行程路线（按日期）", folders.routes)}
  </Document>
</kml>
`;
}

function exportGoogleMapsKml() {
  try {
    const kml = generateTripKml();
    const filename = IS_FRIEND_APP
      ? "hokkaido-2027-friend-google-maps.kml"
      : "hokkaido-2027-google-maps.kml";
    const blob = new Blob([kml], { type: "application/vnd.google-earth.kml+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
    showToast(`已导出 ${filename}，拖入 Google My Maps 即可批量导入`);
  } catch (err) {
    showToast("导出 KML 失败：" + (err.message || "未知错误"));
  }
}

function renderKmlExportCard() {
  return `
    <section class="bg-gradient-to-r from-sky-50 to-indigo-50 rounded-2xl p-3.5 border border-sky-200/90 shadow-sm space-y-2">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-900 flex items-center gap-1.5">🗺️ 批量导入 Google Maps（我的地图）</div>
          <p class="text-[11px] text-slate-600 mt-0.5 leading-relaxed">按类别分层（酒店 / 车站机场 / 正餐 / 逛吃 / 景点 / 备选）+ 每日酒店起止路线（含地面跨城，不含航班），含完整备注与 Google 原生图标。</p>
        </div>
        <button type="button" onclick="exportGoogleMapsKml()" class="shrink-0 px-3 py-2 rounded-xl bg-[#1b365d] hover:bg-[#152a49] text-white text-xs font-bold shadow-sm active:scale-95 transition">📥 导出 Google Maps (.kml)</button>
      </div>
      <div class="text-[10px] text-slate-500 flex items-center justify-between flex-wrap gap-1 pt-1 border-t border-sky-200/60">
        <span>导入：打开 <a href="https://www.google.com/maps/d/" target="_blank" rel="noopener" class="text-sky-700 font-semibold underline">mymaps.google.com</a> → 创建新地图 → 导入该 .kml</span>
        <span>手机 Google Maps「已保存 → 地图」查看</span>
      </div>
    </section>
  `;
}

function getTicketCategory(t) {
  if (t && (t.category === "flight" || t.category === "transit" || t.category === "activity")) {
    return t.category;
  }
  const id = String((t && t.id) || "");
  const title = String((t && t.title) || "");
  if (id.includes("flight") || /ado\d|cx-|航班|航空|AIR DO|ZIPAIR|AC \d|UA \d/i.test(id + " " + title)) {
    return "flight";
  }
  if (/aurora|icewalk|canoe|snowshoe|picchio|破冰船|漫步|独木舟|雪鞋|徒步/i.test(id + " " + title)) {
    return "activity";
  }
  return "transit";
}

function renderBookings(container) {
  const unified = [
    ...HOTELS.map((h) => ({ kind: "hotel", sortDate: h.checkIn, data: h })),
    ...TICKETS.map((t) => ({ kind: getTicketCategory(t), sortDate: t.date, data: t })),
  ].sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  const flightCount = unified.filter((x) => x.kind === "flight").length;
  const transitCount = unified.filter((x) => x.kind === "transit").length;
  const activityCount = unified.filter((x) => x.kind === "activity").length;
  const validFilters = ["all", "hotel", "flight", "transit", "activity"];
  if (!validFilters.includes(state.bookingFilter)) state.bookingFilter = "all";
  const filtered = unified.filter((item) => state.bookingFilter === "all" || item.kind === state.bookingFilter);
  const cadTotal = HOTELS.reduce((acc, h) => acc + (Number(h.cad) || 0), 0);
  const usdTotal = HOTELS.reduce((acc, h) => acc + (Number(h.usd) || 0), 0);
  const cnyTotal = HOTELS.reduce((acc, h) => acc + (Number(h.cny) || 0), 0);

  const authBannerHtml = IS_FRIEND_APP
    ? ""
    : `
      <div class="mt-2.5 flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border ${state.unlockedAuth ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-amber-50 border-amber-200 text-amber-900"}">
        ${
          state.unlockedAuth
            ? `<span class="text-[11px] font-semibold">🔓 已解锁 (${escapeHtml(state.unlockedAuth.username)}) 的预约号与会员号</span><button type="button" onclick="logoutAuth()" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 transition shrink-0">退出登录</button>`
            : '<span class="text-[11px] font-semibold">🔒 预约号与会员号已加密保护</span><button type="button" onclick="openAuthModal()" class="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#1b365d] text-white hover:opacity-90 transition shrink-0">🔐 登录解锁</button>'
        }
      </div>
    `;

  container.innerHTML = `
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
      <div class="flex items-center justify-between">
        <div>
          <h2 class="text-base font-bold text-slate-900">${IS_FRIEND_APP ? "共同住宿与个人票务" : "票务与酒店管理"}</h2>
          <p class="text-[11px] text-slate-500 mt-0.5">${IS_FRIEND_APP ? "仅含你的机票交通与共同北海道住宿/活动" : "按日期排序 · 点击编号或日文站名一键复制"}</p>
        </div>
        <div class="text-right">
          <div class="text-[10px] text-slate-400">${IS_FRIEND_APP ? "共同酒店总计" : "酒店总计 (表格核算)"}</div>
          <div class="text-sm font-bold text-[#1b365d]">$${cadTotal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CAD</div>
          ${usdTotal > 0 ? `<div class="text-[10px] font-semibold text-sky-700">+ $${usdTotal.toFixed(2)} USD (SFO)</div>` : ""}
          ${cnyTotal > 0 ? `<div class="text-[10px] font-semibold text-sky-700">+ ¥${cnyTotal.toFixed(2)} CNY (成田9h)</div>` : ""}
        </div>
      </div>

      ${authBannerHtml}

      <div class="mt-2.5 px-2.5 py-2 rounded-xl bg-yellow-50 border border-amber-200 text-[11px] text-amber-950 leading-relaxed">
        <b>💴 北海道住宿税提醒（2026/04 起施行）：</b>北海道全道及札幌/函馆/洞爷湖/旭川/钏路/网走等市町村均开征住宿税，即使房费已全额预付，<b>前台入住仍需另付每人每晚约 ¥200–¥500 住宿税</b>（温泉酒店另加 ¥100–¥150 入汤税）。
      </div>

      <div class="mt-3 grid grid-cols-5 gap-1.5">
        ${[
          { key: "all", label: `全部 ${unified.length}` },
          { key: "hotel", label: `酒店 ${HOTELS.length}` },
          { key: "flight", label: `机票 ${flightCount}` },
          { key: "transit", label: `车票 ${transitCount}` },
          { key: "activity", label: `活动 ${activityCount}` },
        ]
          .map(
            (f) =>
              `<button onclick="setBookingFilter('${f.key}')" class="text-[11px] font-semibold py-2 px-1 rounded-xl border transition whitespace-nowrap ${state.bookingFilter === f.key ? "bg-[#1b365d] text-white border-[#1b365d]" : "bg-slate-50 text-slate-600 border-slate-200"}">${f.label}</button>`
          )
          .join("")}
      </div>
    </section>

    ${renderKmlExportCard()}

    ${IS_FRIEND_APP ? "" : '<section id="bookings-deadline-advisor-slot"></section>'}

    ${renderFlightSummaryCard()}

    <section class="space-y-3">
      ${filtered
        .map((entry) => {
          if (entry.kind === "hotel") {
            const h = entry.data;
            const checked = !!state.checkedItems[h.id];
            const showWarning = !IS_FRIEND_APP && !!h.warningNote;
            const priceHtml = h.usd
              ? `$${h.usd.toFixed(2)} USD`
              : h.cny
              ? `¥${Number(h.cny).toFixed(2)} CNY`
              : h.cad != null
              ? `$${h.cad.toFixed(2)} CAD`
              : "待定";
            const secretHtml = IS_FRIEND_APP
              ? ""
              : (() => {
                  const sec = getSecretFor("hotels", h.id);
                  if (sec && sec.value) {
                    return `<div class="mt-2 flex gap-2"><button onclick="copyText('${escapeHtml(sec.value)}')" class="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1">🔑 ${escapeHtml(sec.label || h.secretLabel || "编号")}: ${escapeHtml(sec.value)} <i data-lucide="copy" class="w-3 h-3"></i></button></div>`;
                  }
                  if (h.hasSecret) {
                    return `<div class="mt-2 flex gap-2"><button type="button" onclick="openAuthModal()" class="text-[11px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1">🔒 登录后查看${escapeHtml(h.secretLabel || "预约号/会员号")}</button></div>`;
                  }
                  return "";
                })();

            return `
              <div class="bg-white rounded-2xl p-3.5 shadow-sm border ${showWarning ? "border-rose-300 ring-1 ring-rose-100" : "border-slate-200"} ${checked ? "opacity-75" : ""}">
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleCheck('${h.id}')" class="w-4 h-4 accent-[#1b365d] rounded cursor-pointer" />
                    <span class="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-[#1b365d]">🏨 ${h.city} · ${h.nights}晚</span>
                    <span class="text-[11px] font-semibold px-2 py-0.5 rounded ${h.status === "已预付" ? "bg-emerald-100 text-emerald-800" : h.status === "待订" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}">${h.status}</span>
                  </div>
                  <div class="text-right">
                    <div class="text-sm font-bold text-slate-900">${priceHtml}</div>
                    ${h.jpy ? `<div class="text-[10px] text-slate-500">¥${h.jpy.toLocaleString()}</div>` : ""}
                  </div>
                </div>

                <div class="mt-2 font-bold text-sm text-slate-900">${h.name}</div>
                <div class="mt-1 text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                  <span>📅 ${h.checkIn} → ${h.checkOut}</span>
                  <span>🛏️ ${h.roomType}</span>
                </div>

                <div class="mt-2 flex items-center justify-between text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                  ${
                    !IS_FRIEND_APP && h.cancelDeadline
                      ? `<span class="text-rose-600 font-semibold">最晚可退：${h.cancelDeadline}${h.cancelDeadlineTime ? " " + h.cancelDeadlineTime : ""}</span>`
                      : `<span class="text-slate-500 font-medium">${h.profiles && h.profiles.length === 2 ? "👥 共同入住" : "🛏️ 个人住宿"}</span>`
                  }
                  <a href="${h.link}" target="_blank" rel="noopener" class="text-blue-600 font-semibold flex items-center gap-1 hover:underline">
                    <span>${h.linkLabel}</span>
                    <i data-lucide="external-link" class="w-3 h-3"></i>
                  </a>
                </div>

                ${secretHtml}
                ${h.note ? `<p class="mt-2 text-[11px] ${showWarning ? "text-rose-700 font-semibold bg-rose-50 p-2 rounded-lg" : "text-slate-500"} leading-relaxed">${h.note}</p>` : ""}
              </div>
            `;
          }

          const t = entry.data;
          const checked = !!state.checkedItems[t.id];
          const ticketPriceHtml = t.cny
            ? `<div class="text-right"><div class="text-sm font-bold text-slate-900">¥${t.cny.toLocaleString()} CNY</div>${t.priceNote ? `<div class="text-[10px] text-slate-500">${escapeHtml(t.priceNote)}</div>` : ""}</div>`
            : t.jpy
            ? `<div class="text-right"><div class="text-sm font-bold text-slate-900">¥${t.jpy.toLocaleString()}</div>${t.priceNote ? `<div class="text-[10px] text-slate-500">${escapeHtml(t.priceNote)}</div>` : ""}</div>`
            : `<div class="text-right"><div class="text-xs text-slate-400">待定/自购</div>${t.priceNote ? `<div class="text-[10px] text-slate-500">${escapeHtml(t.priceNote)}</div>` : ""}</div>`;
          const ticketStatusCls =
            t.status === "已预付" || t.status === "已订"
              ? "bg-emerald-100 text-emerald-800"
              : t.status === "待开售" || t.status === "待预订"
              ? "bg-amber-100 text-amber-800"
              : "bg-sky-100 text-sky-800";
          const stationJpHtml = t.stationJp
            ? (() => {
                const legsHtml = String(t.stationJp)
                  .split(/\s*\/\s*/)
                  .map((leg) => {
                    const tokens = leg.split(/(\s*(?:→|⇄)\s*)/);
                    return tokens
                      .map((tok) => {
                        const trimmed = tok.trim();
                        if (!trimmed) return "";
                        if (trimmed === "→" || trimmed === "⇄") {
                          return `<span class="text-slate-400 font-bold mx-0.5">${trimmed}</span>`;
                        }
                        const copyVal = trimmed.replace(/\s*[（(][^）)]*[）)]\s*$/g, "").trim() || trimmed;
                        return `<button type="button" data-copy="${escapeHtml(copyVal)}" onclick="copyText(this.dataset.copy)" title="点击复制日文站名" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white hover:bg-indigo-50 border border-indigo-200/90 text-[11px] font-semibold text-indigo-950 transition active:scale-95">${escapeHtml(trimmed)}<span class="text-[9px] text-indigo-400 ml-0.5">📋</span></button>`;
                      })
                      .join("");
                  })
                  .join('<span class="text-slate-300 mx-1">|</span>');
                return `<div class="mt-1.5 flex flex-wrap items-center gap-1 bg-indigo-50/60 border border-indigo-100 rounded-lg px-2 py-1.5"><span class="text-[10px] font-bold text-indigo-700 shrink-0">🚉 日文站名：</span><span class="flex flex-wrap items-center gap-1">${legsHtml}</span></div>`;
              })()
            : "";
          const buyGuideHtml = t.buyGuide
            ? `<div class="mt-2 px-2.5 py-2 rounded-lg bg-sky-50/80 border border-sky-200/80 text-[11px] text-slate-700 leading-relaxed"><span class="font-bold text-sky-900">📌 购票/乘车指南：</span>${escapeHtml(t.buyGuide)}</div>`
            : "";
          const ticketSecretHtml = IS_FRIEND_APP
            ? ""
            : (() => {
                const sec = getSecretFor("tickets", t.id);
                if (sec && sec.value) {
                  return `<div class="mt-2"><button onclick="copyText('${escapeHtml(sec.value)}')" class="text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-900 px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5"><span>📋 ${escapeHtml(sec.label || t.secretLabel || "预约号")}：${escapeHtml(sec.value)}</span><i data-lucide="copy" class="w-3 h-3"></i></button></div>`;
                }
                if (t.hasSecret) {
                  return `<div class="mt-2"><button type="button" onclick="openAuthModal()" class="text-[11px] bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1.5">🔒 登录后查看${escapeHtml(t.secretLabel || "预约号")}</button></div>`;
                }
                return "";
              })();

          const actionTagsHtml = Array.isArray(t.actionTags) && t.actionTags.length
            ? t.actionTags
                .map((tag) => {
                  const isExchange = /换票/.test(tag);
                  const isBaseFare = /乘车券/.test(tag);
                  const cls = isExchange
                    ? "bg-rose-100 text-rose-800 border-rose-200"
                    : isBaseFare
                    ? "bg-violet-100 text-violet-800 border-violet-200"
                    : "bg-amber-100 text-amber-800 border-amber-200";
                  const icon = isExchange ? "🎟️" : isBaseFare ? "🎫" : "🏷️";
                  return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${cls}">${icon} ${escapeHtml(tag)}</span>`;
                })
                .join("")
            : "";

          const catIcon = entry.kind === "flight" ? "✈️" : entry.kind === "activity" ? "🎯" : "🚆";
          const catBadgeCls =
            entry.kind === "flight"
              ? "bg-sky-50 text-sky-800"
              : entry.kind === "activity"
              ? "bg-teal-50 text-teal-800"
              : "bg-amber-50 text-amber-800";

          return `
            <div class="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200 ${checked ? "opacity-75" : ""}">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center flex-wrap gap-1.5">
                  <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleCheck('${t.id}')" class="w-4 h-4 accent-[#1b365d] rounded cursor-pointer" />
                  <span class="text-[11px] font-bold px-2 py-0.5 rounded ${catBadgeCls}">${catIcon} ${t.date} ${t.time}</span>
                  <span class="text-[11px] font-semibold px-2 py-0.5 rounded ${ticketStatusCls}">${t.status}</span>
                  ${actionTagsHtml}
                </div>
                ${ticketPriceHtml}
              </div>

              <div class="mt-2 font-bold text-sm text-slate-900">${t.title}</div>

              ${stationJpHtml}

              <div class="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                <div class="space-x-2">
                  ${t.seat ? `<span class="text-[#1b365d] font-semibold">座位：<b>${t.seat}</b></span>` : ""}${t.openDate ? `<span class="text-slate-600">开售：<b>${t.openDate}</b></span>` : ""}
                  ${!IS_FRIEND_APP && t.cancelDeadline ? `<span class="text-rose-600 font-semibold">最晚退：${t.cancelDeadline}</span>` : ""}
                </div>
                ${
                  t.link
                    ? `<a href="${t.link}" target="_blank" rel="noopener" class="text-blue-600 font-semibold flex items-center gap-1 hover:underline"><span>${t.linkLabel}</span><i data-lucide="external-link" class="w-3 h-3"></i></a>`
                    : ""
                }
              </div>

              ${ticketSecretHtml}
              ${buyGuideHtml}
              ${t.note ? `<p class="mt-2 text-[11px] text-slate-500 leading-relaxed">${t.note}</p>` : ""}
            </div>
          `;
        })
        .join("")}
    </section>
  `;
  if (!IS_FRIEND_APP) renderBookingsDeadlineChecker();
}

function getLocalTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function sortCorridorsByCurrentDate(list, todayStr = getLocalTodayStr()) {
  const cmp = (a, b) => {
    const dCmp = String(a.date || "").localeCompare(String(b.date || ""));
    if (dCmp !== 0) return dCmp;
    return (a.mode === "机场" ? 1 : 0) - (b.mode === "机场" ? 1 : 0);
  };
  const upcoming = [];
  const past = [];
  list.forEach((c) => {
    if (c.date && c.date < todayStr) past.push(c);
    else upcoming.push(c);
  });
  upcoming.sort(cmp);
  past.sort(cmp);
  return { upcoming, past, ordered: [...upcoming, ...past], todayStr };
}

function renderTransitItemCard(c, isPast = false) {
  const isAirport = c.mode === "机场";
  const w = state.transitWeather[c.id];
  const omBadge = w
    ? w.risk === "high"
      ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">🔴 高风险</span>'
      : w.risk === "warn"
      ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">🟡 注意</span>'
      : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">🟢 正常</span>'
    : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">待刷新</span>';
  const aiAdvice = state.aiTransitAdvice;
  const aiRoute = aiAdvice?.routes?.[c.id];
  let aiBadge = '<span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">AI 实况：待抓取</span>';
  let aiReasonHtml = "";
  if (aiAdvice && !aiAdvice.error) {
    if (aiAdvice.usedSearch) {
      if (aiRoute) {
        const imp = aiRoute.impact || aiRoute.status || "normal";
        if (isAirport) {
          aiBadge =
            imp === "affected" || imp === "danger"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">🔴 航班欠航/大面积延误</span>'
              : imp === "other_section"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 font-bold">🟢 羽田线正常（他航线延误）</span>'
              : imp === "caution"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">🟡 延误/强风除雪警戒</span>'
              : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">🟢 航班起降正常</span>';
        } else {
          aiBadge =
            imp === "affected" || imp === "danger"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">🔴 本段停运/封路</span>'
              : imp === "other_section"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 font-bold">🟢 本段正常（他段停运）</span>'
              : imp === "caution"
              ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">🟡 延误/警戒/部分受影响</span>'
              : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">🟢 本段运行正常</span>';
        }
        if (aiRoute.reason) {
          aiReasonHtml = `<span class="text-[11px] ${imp === "affected" || imp === "danger" ? "text-rose-800" : imp === "other_section" ? "text-teal-800" : "text-indigo-900"} font-medium">${escapeHtml(aiRoute.reason)}</span>`;
        }
      } else {
        aiBadge = '<span class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">AI 实况：已联网汇总(见上方)</span>';
      }
    } else {
      aiBadge = '<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">AI 实况：仅气象推理（未联网）</span>';
    }
  }
  const aiUpdatedHtml =
    aiAdvice && !aiAdvice.error && aiAdvice.updatedAt
      ? `<span class="text-[10px] text-indigo-500 font-normal">上次更新 ${escapeHtml(aiAdvice.updatedAt)}</span>`
      : "";
  const modeBadgeCls = isAirport
    ? "bg-sky-50 text-sky-800 border-sky-200"
    : c.mode === "JR"
    ? "bg-blue-50 text-blue-700 border-blue-200"
    : c.mode === "巴士"
    ? "bg-amber-50 text-amber-800 border-amber-200"
    : "bg-indigo-50 text-indigo-700 border-indigo-200";
  return `
    <div class="bg-white rounded-2xl p-3.5 shadow-sm border ${isAirport ? "border-sky-200" : "border-slate-200"} ${isPast ? "opacity-75" : ""}">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-md ${isPast ? "bg-slate-500" : "bg-slate-900"} text-white">${c.dateLabel}</span>
            <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border ${modeBadgeCls}">${isAirport ? "✈️ 机场" : c.mode}</span>
            ${c.airportCode ? `<span class="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">${escapeHtml(c.airportCode)}</span>` : ""}
            ${isPast ? '<span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">已过日期</span>' : ""}
          </div>
          <div class="text-sm font-bold text-slate-900 mt-1">${c.title}</div>
        </div>
        ${
          c.statusUrl
            ? `<a href="${escapeHtml(c.statusUrl)}" target="_blank" rel="noopener" class="text-[10px] font-semibold px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 shrink-0 flex items-center gap-1 transition"><span>官方实况</span><i data-lucide="external-link" class="w-3 h-3"></i></a>`
            : ""
        }
      </div>
      <div class="text-[11px] text-[#1b365d] bg-slate-50 rounded-lg px-2 py-1.5 mt-1.5 border border-slate-100 leading-snug">
        <span class="font-semibold">参考依据：</span>${c.refBasis}
      </div>

      <div class="mt-2.5 space-y-1.5">
        <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-2.5 py-1.5 border border-slate-100">
          <span class="text-[11px] font-semibold text-slate-700">🌦️ Open-Meteo 风雪风险 (今明2日)</span>
          ${omBadge}
        </div>
        ${
          w
            ? `<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 px-2"><span>${w.icon} ${w.desc}</span><span>🌡️ ${w.min2d}~${w.max2d}°C</span><span>💨 最高风 ${w.wind} km/h</span><span>❄️ 2日雪 ${w.snow} cm</span></div>`
            : ""
        }

        <div class="flex flex-wrap items-center justify-between gap-1.5 bg-indigo-50/70 rounded-xl px-2.5 py-1.5 border border-indigo-100">
          <div class="flex flex-col">
            <span class="text-[11px] font-semibold text-indigo-950">🤖 AI 实况联动状态</span>
            ${aiUpdatedHtml}
          </div>
          ${aiBadge}
        </div>
        ${aiReasonHtml ? `<div class="px-2">${aiReasonHtml}</div>` : ""}
      </div>

      <p class="mt-2 text-[11px] text-slate-500 leading-relaxed">${c.roadNote}</p>
    </div>
  `;
}

function renderTransit(container) {
  const { upcoming, past, ordered } = sortCorridorsByCurrentDate(CORRIDORS);
  const airportCorridors = sortCorridorsByCurrentDate(CORRIDORS.filter((c) => c.mode === "机场")).ordered;
  container.innerHTML = `
    <section class="bg-white rounded-2xl p-4 shadow-sm border border-slate-200">
      <div class="flex items-center justify-between gap-2">
        <div>
          <h2 class="text-base font-bold text-slate-900">北海道交通预警中心</h2>
          <p class="text-[11px] text-slate-500 mt-0.5">覆盖 <b>未来 2 天（今明两日）</b> · 含JR计划停运窗口、道路与机场起降</p>
        </div>
        <button id="btn-refresh-transit" onclick="fetchLiveCorridorWeather()" class="text-xs font-semibold bg-[#1b365d] text-white px-3 py-2 rounded-xl flex items-center gap-1.5 active:scale-95 transition shrink-0">
          <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
          <span>刷新状态</span>
        </button>
      </div>
      ${state.transitUpdatedAt ? `<div class="text-[10px] text-emerald-600 font-medium mt-2">上次刷新：${escapeHtml(state.transitUpdatedAt)} · Open-Meteo 未来 2 天（今明两日）风雪评估</div>` : ""}

      <button type="button" onclick="runAiTransitStatus()" ${state.aiTransitLoading ? "disabled" : ""} class="mt-3 w-full text-xs font-semibold bg-gradient-to-r from-[#1b365d] to-indigo-700 text-white py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition disabled:opacity-60">
        <span>${state.aiTransitLoading ? "⏳ Gemini 正在联网检索今明2日 JR、封路与机场情报..." : "✨ AI 实时抓取 JR / 封路 / 机场情报 (今明2日)"}</span>
      </button>

      ${
        state.aiTransitAdvice
          ? state.aiTransitAdvice.error
            ? `<div class="mt-2.5 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">⚠️ AI 情报抓取失败：${escapeHtml(state.aiTransitAdvice.error)}</div>`
            : `
              <div class="mt-2.5 p-3 rounded-xl bg-indigo-50/90 border border-indigo-200 text-xs text-slate-800 space-y-2">
                <div class="flex items-center justify-between gap-2 text-[11px] font-bold text-indigo-900">
                  <span>✨ Gemini 实时交通运行情报 ${state.aiTransitAdvice.usedSearch ? "(已联网)" : "(气象推理)"}</span>
                  <span class="font-normal text-indigo-500 shrink-0">${state.aiTransitAdvice.updatedAt ? "上次更新 " + escapeHtml(state.aiTransitAdvice.updatedAt) : ""}</span>
                </div>
                ${state.aiTransitAdvice.fallbackNote ? `<div class="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 p-2 rounded-lg">${escapeHtml(state.aiTransitAdvice.fallbackNote)}</div>` : ""}
                <div class="leading-relaxed">${formatAiText(state.aiTransitAdvice.text)}</div>
                ${
                  state.aiTransitAdvice.sources && state.aiTransitAdvice.sources.length
                    ? `<div class="pt-1.5 border-t border-indigo-200/70 flex flex-wrap gap-1.5">${state.aiTransitAdvice.sources.map((s) => `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener" class="text-[10px] bg-white border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded-full hover:underline truncate max-w-[200px]">🔗 ${escapeHtml(s.title)}</a>`).join("")}</div>`
                    : ""
                }
              </div>
            `
          : ""
      }

      <div class="grid grid-cols-1 gap-2 mt-3">
        <a href="https://www3.jrhokkaido.co.jp/webunkou/index.asp" target="_blank" rel="noopener" class="flex items-center justify-between p-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 hover:bg-sky-100 transition">
          <div class="flex items-center gap-2.5">
            <span class="text-lg">🚆</span>
            <div>
              <div class="text-xs font-bold">JR北海道 列车运行情报 (官方实时停运/延误)</div>
              <div class="text-[10px] text-sky-700">jrhokkaido.co.jp/webunkou · 每日早晚必查</div>
            </div>
          </div>
          <i data-lucide="external-link" class="w-4 h-4 text-sky-700"></i>
        </a>

        <a href="https://info-road.hdb.hkd.mlit.go.jp/RoadInfo/index.htm" target="_blank" rel="noopener" class="flex items-center justify-between p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 hover:bg-amber-100 transition">
          <div class="flex items-center gap-2.5">
            <span class="text-lg">🚧</span>
            <div>
              <div class="text-xs font-bold">北海道道路情报 (国土交通省·封路/暴风雪通行止)</div>
              <div class="text-[10px] text-amber-700">info-road.hdb.hkd.mlit.go.jp · 巴士与山道必备</div>
            </div>
          </div>
          <i data-lucide="external-link" class="w-4 h-4 text-amber-700"></i>
        </a>

        <a href="https://www.jma.go.jp/bosai/warning/" target="_blank" rel="noopener" class="flex items-center justify-between p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 hover:bg-rose-100 transition">
          <div class="flex items-center gap-2.5">
            <span class="text-lg">🌀</span>
            <div>
              <div class="text-xs font-bold">日本气象厅 (JMA) 暴风雪/大雪警报</div>
              <div class="text-[10px] text-rose-700">jma.go.jp/bosai/warning · 极光号出海参考</div>
            </div>
          </div>
          <i data-lucide="external-link" class="w-4 h-4 text-rose-700"></i>
        </a>

        ${
          airportCorridors.length
            ? `<div class="grid ${airportCorridors.length >= 3 ? "grid-cols-3" : "grid-cols-2"} gap-1.5 pt-0.5">${airportCorridors
                .map(
                  (a) =>
                    `<a href="${escapeHtml(a.statusUrl || "#")}" target="_blank" rel="noopener" class="flex items-center justify-center gap-1 py-2 px-2 rounded-xl bg-indigo-50/80 hover:bg-indigo-100 border border-indigo-200 text-indigo-950 text-[11px] font-bold transition"><span>✈️ ${escapeHtml(a.title.split(" (")[0])}</span><span class="text-[10px] text-indigo-600">↗</span></a>`
                )
                .join("")}</div>`
            : ""
        }
      </div>
    </section>

    <section class="space-y-2.5">
      <div class="text-xs font-bold text-slate-600 px-1">🚆✈️ 机场与 JR / 巴士实况（共 ${ordered.length} 项 · 按日期升序，已过日期置底）</div>
      ${upcoming.map((c) => renderTransitItemCard(c, false)).join("")}
      ${
        past.length
          ? `${upcoming.length ? `<div class="text-[11px] font-semibold text-slate-400 px-1 pt-2">已过日期（置底 · 共 ${past.length} 项）</div>` : ""}${past
              .map((c) => renderTransitItemCard(c, true))
              .join("")}`
          : ""
      }
    </section>

    <section id="transit-drift-ice-slot"></section>
  `;
  updateDriftIceSlots();
  if (!state.driftIceWeather && !state.driftIceLoading) fetchDriftIceWeather(false);
  if (!state.transitUpdatedAt) fetchLiveCorridorWeather();
}

function getSecretFor(kind, id) {
  if (IS_FRIEND_APP || !state.unlockedAuth || !state.unlockedAuth.secrets) return null;
  const group = state.unlockedAuth.secrets[kind];
  if (!group || !group[id]) return null;
  const entry = group[id];
  if (typeof entry === "string") return entry.trim() ? { label: "", value: entry.trim() } : null;
  return entry && String(entry.value || "").trim() ? { label: entry.label || "", value: String(entry.value).trim() } : null;
}

function updateAuthHeaderBtn() {
  const btn = document.getElementById("btn-auth-unlock");
  if (IS_FRIEND_APP) {
    if (btn) btn.classList.add("hidden");
    return;
  }
  const lbl = document.getElementById("auth-btn-label");
  if (lbl) lbl.textContent = state.unlockedAuth ? "🔓 " + state.unlockedAuth.username : "🔐 登录";
}

function authB64ToBuf(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

async function decryptAccountPayload(account, password) {
  const salt = new Uint8Array(authB64ToBuf(account.salt));
  const iv = new Uint8Array(authB64ToBuf(account.iv));
  const cipherBuf = authB64ToBuf(account.ciphertext);
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  const aesKey = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: AUTH_PBKDF2_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, cipherBuf);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

function openAuthModal() {
  if (IS_FRIEND_APP) return;
  const modal = document.getElementById("auth-modal");
  const body = document.getElementById("auth-modal-body");
  if (!modal || !body) return;
  if (state.unlockedAuth) {
    const hCount =
      state.unlockedAuth.secrets && state.unlockedAuth.secrets.hotels
        ? Object.values(state.unlockedAuth.secrets.hotels).filter((x) => x && String(x.value || "").trim()).length
        : 0;
    const tCount =
      state.unlockedAuth.secrets && state.unlockedAuth.secrets.tickets
        ? Object.values(state.unlockedAuth.secrets.tickets).filter((x) => x && String(x.value || "").trim()).length
        : 0;
    body.innerHTML = `
      <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 space-y-1">
        <div class="font-bold">✅ 当前已解锁账号：${escapeHtml(state.unlockedAuth.username)}</div>
        <div>已加载 ${hCount} 项酒店编号、${tCount} 项票务预约号（持久化保存在本地浏览器）。</div>
      </div>
      <button type="button" onclick="logoutAuth()" class="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition">
        🚪 退出登录（重新隐藏编号）
      </button>
    `;
  } else {
    const emptyHint =
      ENCRYPTED_ACCOUNTS.length === 0
        ? '<div class="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 leading-relaxed">⚠️ 当前尚未嵌入加密账号密文。请先使用「旅行账号加密生成器」生成密文 JSON 并发给助手嵌入，之后即可在此输入用户名与密码解锁。</div>'
        : '<p class="text-[11px] text-slate-600 leading-relaxed bg-sky-50 border border-sky-200 rounded-xl p-2.5">🔒 本地 Web Crypto AES-GCM 解密，密码不会上传。解锁后将在当前浏览器持久化保存，直到您退出登录。</p>';
    body.innerHTML = `
      ${emptyHint}
      <div class="space-y-2">
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1" for="input-auth-user">用户名</label>
          <input id="input-auth-user" type="text" value="" placeholder="输入用户名" class="w-full text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#1b365d]" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1" for="input-auth-pass">解锁密码</label>
          <div class="flex gap-1.5">
            <input id="input-auth-pass" type="password" placeholder="输入密码" class="flex-1 text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#1b365d]" />
            <button type="button" onclick="toggleAuthPassVis()" id="btn-toggle-auth-pass" class="text-xs px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100">显示</button>
          </div>
        </div>
      </div>
      <div id="auth-error-msg" class="hidden text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2"></div>
      <button type="button" onclick="submitAuthLogin()" class="w-full py-2.5 rounded-xl bg-[#1b365d] hover:opacity-95 text-white text-xs font-semibold transition">
        🔓 登录解锁
      </button>
    `;
  }
  modal.classList.remove("hidden");
  if (window.lucide) lucide.createIcons();
}

function closeAuthModal() {
  const modal = document.getElementById("auth-modal");
  if (modal) modal.classList.add("hidden");
}

function toggleAuthPassVis() {
  const inp = document.getElementById("input-auth-pass");
  const btn = document.getElementById("btn-toggle-auth-pass");
  if (!inp || !btn) return;
  const isPwd = inp.type === "password";
  inp.type = isPwd ? "text" : "password";
  btn.textContent = isPwd ? "隐藏" : "显示";
}

async function submitAuthLogin() {
  const errEl = document.getElementById("auth-error-msg");
  const showErr = (msg) => {
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove("hidden");
    }
  };
  if (ENCRYPTED_ACCOUNTS.length === 0) {
    return void showErr("尚未嵌入加密账号密文，请先使用「旅行账号加密生成器」生成密文并发给助手嵌入。");
  }
  const username = (document.getElementById("input-auth-user")?.value || "").trim();
  const password = document.getElementById("input-auth-pass")?.value || "";
  if (!username || !password) return void showErr("请输入用户名和密码。");
  const acc = ENCRYPTED_ACCOUNTS.find((a) => a.username === username);
  if (!acc) return void showErr("未找到该用户名。");
  try {
    const secrets = await decryptAccountPayload(acc, password);
    state.unlockedAuth = { username: acc.username, secrets };
    try {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(state.unlockedAuth));
    } catch (e) {}
    updateAuthHeaderBtn();
    closeAuthModal();
    render();
    showToast("🔓 已解锁预约号与会员号！");
  } catch (e) {
    showErr("密码错误或密文校验失败，请重试。");
  }
}

function logoutAuth() {
  state.unlockedAuth = null;
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch (e) {}
  updateAuthHeaderBtn();
  closeAuthModal();
  render();
  showToast("已退出登录，敏感编号已重新隐藏");
}

function resetAiTimeline(dateStr) {
  const dayObj = DAYS.find((d) => d.date === dateStr);
  if (!dayObj) return;
  if (dayObj.friend && !dayObj.isBridgeDay) {
    delete state.aiTimelines[dateStr];
    try {
      localStorage.setItem(AI_TIMELINES_KEY, JSON.stringify(state.aiTimelines));
    } catch (e) {}
    pushToCloud(`timelines/${dateStr}`, null);
  } else if (!dayObj.friend) {
    delete state.privateTimelines[dateStr];
    try {
      localStorage.setItem(PRIVATE_TIMELINES_KEY, JSON.stringify(state.privateTimelines));
    } catch (e) {}
    pushToCloud(`${CLOUD_PATHS.privateTimelines}/${dateStr}`, null);
    if (!IS_FRIEND_APP && state.aiTimelines[dateStr]) {
      delete state.aiTimelines[dateStr];
      try {
        localStorage.setItem(AI_TIMELINES_KEY, JSON.stringify(state.aiTimelines));
      } catch (e) {}
      pushToCloud(`timelines/${dateStr}`, null);
    }
  } else {
    // Bridge day: restore both private and shared overrides if present
    if (state.privateTimelines[dateStr]) {
      delete state.privateTimelines[dateStr];
      try {
        localStorage.setItem(PRIVATE_TIMELINES_KEY, JSON.stringify(state.privateTimelines));
      } catch (e) {}
      pushToCloud(`${CLOUD_PATHS.privateTimelines}/${dateStr}`, null);
    }
    if (state.aiTimelines[dateStr]) {
      delete state.aiTimelines[dateStr];
      try {
        localStorage.setItem(AI_TIMELINES_KEY, JSON.stringify(state.aiTimelines));
      } catch (e) {}
      pushToCloud(`timelines/${dateStr}`, null);
    }
  }
  state.replanResult = null;
  showToast("已恢复原定行程");
  render();
}

// =========================================================================
// PR-3: Global Backup Pool & Floating "📍 附近备选" Drawer
// =========================================================================

const BACKUP_CATEGORY_META = {
  all: { label: "全部", icon: "✨" },
  meal: { label: "正餐", icon: "🍽️" },
  dessert: { label: "甜品咖啡", icon: "☕" },
  spot: { label: "景点", icon: "⛄" },
};

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceKm(km) {
  if (!Number.isFinite(km)) return "";
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)}m`;
  if (km < 10) return `${km.toFixed(1)}km`;
  return `${Math.round(km)}km`;
}

function normalizeBackupCityKey(cityKey) {
  if (cityKey === "Biei") return "BieiFurano";
  return cityKey || "Sapporo";
}

function collectActiveItineraryCorpus() {
  const parts = [];
  for (const d of DAYS) {
    const tl = getEffectiveTimelineInfo(d.date).timeline || [];
    for (const item of tl) {
      if (!item) continue;
      if (item.title) parts.push(item.title);
      if (item.mapsQuery) parts.push(item.mapsQuery);
      if (item.aiMealDetail && item.aiMealDetail.name) parts.push(item.aiMealDetail.name);
      if (item.walkFoodGuide && Array.isArray(item.walkFoodGuide.stops)) {
        for (const stop of item.walkFoodGuide.stops) {
          if (!stop || stop.isBackup) continue;
          if (stop.name) parts.push(stop.name);
          if (stop.mapsQuery) parts.push(stop.mapsQuery);
        }
      }
    }
  }
  return parts.join("\n").toLowerCase();
}

function isBackupInActiveSchedule(item, corpusLower) {
  if (!item || !corpusLower) return false;
  const keywords =
    Array.isArray(item.matchKeywords) && item.matchKeywords.length > 0
      ? item.matchKeywords
      : [item.name];
  return keywords.some((kw) => {
    const needle = String(kw || "").trim().toLowerCase();
    return needle.length >= 2 && corpusLower.includes(needle);
  });
}

function getBackupEvalClock() {
  const weekMap = { Sun: "周日", Mon: "周一", Tue: "周二", Wed: "周三", Thu: "周四", Fri: "周五", Sat: "周六" };
  const idxMap = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  if (state.simTimeEnabled && typeof state.simTimeMinutes === "number" && dayObj) {
    const dt = new Date(`${dayObj.date}T12:00:00Z`);
    const weekdayZh = idxMap[dt.getUTCDay()] || (dayObj.weekday || "周一").replace(/（.*）/, "");
    return {
      minutes: state.simTimeMinutes,
      weekdayZh,
      isSim: true,
      label: `模拟 ${weekdayZh} ${formatMinutesToHHMM(state.simTimeMinutes)}`,
    };
  }
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const getPart = (t) => (parts.find((p) => p.type === t) || {}).value || "";
    const hh = parseInt(getPart("hour"), 10) % 24;
    const mm = parseInt(getPart("minute"), 10) || 0;
    const weekdayZh = weekMap[getPart("weekday")] || "周一";
    const mins = hh * 60 + mm;
    return {
      minutes: mins,
      weekdayZh,
      isSim: false,
      label: `日本 ${weekdayZh} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`,
    };
  } catch (e) {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const weekdayZh = idxMap[now.getDay()] || "周一";
    return {
      minutes: mins,
      weekdayZh,
      isSim: false,
      label: `${weekdayZh} ${formatMinutesToHHMM(mins)}`,
    };
  }
}

function evaluateBackupOpenState(item, clock) {
  const closedStr = String(item.closedDay || "");
  if (closedStr && clock && clock.weekdayZh && closedStr.includes(clock.weekdayZh)) {
    return { open: false, badge: `今日定休 (${closedStr})`, tone: "closed" };
  }
  const hoursStr = String(item.hours || "").trim();
  if (!hoursStr || /全天|24小时|24H/i.test(hoursStr)) {
    return { open: true, badge: "全天开放", tone: "open" };
  }
  const re = /(\d{1,2}):(\d{2})\s*[–—\-~～]\s*(\d{1,2}):(\d{2})/g;
  let match;
  let foundRange = false;
  let inRange = false;
  while ((match = re.exec(hoursStr)) !== null) {
    foundRange = true;
    const sM = parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
    const eM = parseInt(match[3], 10) * 60 + parseInt(match[4], 10);
    if (eM > sM) {
      if (clock.minutes >= sM && clock.minutes < eM) inRange = true;
    } else {
      if (clock.minutes >= sM || clock.minutes < eM) inRange = true;
    }
  }
  if (!foundRange) {
    return { open: true, badge: hoursStr, tone: "neutral" };
  }
  if (inRange) {
    return {
      open: true,
      badge: closedStr === "不定休" ? "营业时段内 (不定休)" : "此刻营业中",
      tone: "open",
    };
  }
  return { open: false, badge: "非营业时段", tone: "closed" };
}

function getBackupDaySpotsWithCoords(dayObj) {
  if (!dayObj) return [];
  const tl = getEffectiveTimelineInfo(dayObj.date).timeline || [];
  const out = [];
  tl.forEach((it, idx) => {
    if (it && typeof it.lat === "number" && typeof it.lng === "number") {
      out.push({
        key: `spot:${idx}`,
        idx,
        time: it.time || "",
        title: it.title || `节点 ${idx + 1}`,
        lat: it.lat,
        lng: it.lng,
      });
    }
  });
  return out;
}

function resolveBackupAnchor() {
  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const dayCityKey = normalizeBackupCityKey(dayObj && dayObj.cityKey);
  const dayCity = CITIES[dayCityKey] || CITIES.Sapporo || { name: "札幌", lat: 43.0618, lon: 141.3545 };
  const spots = getBackupDaySpotsWithCoords(dayObj);

  if (state.backupAnchorKey && state.backupAnchorKey.startsWith("spot:")) {
    const found = spots.find((s) => s.key === state.backupAnchorKey);
    if (found) {
      return {
        lat: found.lat,
        lng: found.lng,
        cityKey: dayCityKey,
        label: `景点基准：${found.title}`,
        source: "spot",
      };
    }
  }
  if (state.backupAnchorKey && state.backupAnchorKey.startsWith("city:")) {
    const ck = state.backupAnchorKey.slice(5);
    const c = CITIES[ck];
    if (c && typeof c.lat === "number" && typeof c.lon === "number") {
      return {
        lat: c.lat,
        lng: c.lon,
        cityKey: ck,
        label: `城市中心：${c.name}`,
        source: "city",
      };
    }
  }
  if (state.backupGeo && typeof state.backupGeo.lat === "number" && typeof state.backupGeo.lng === "number") {
    return {
      lat: state.backupGeo.lat,
      lng: state.backupGeo.lng,
      cityKey: dayCityKey,
      label: "GPS 实时定位",
      source: "gps",
    };
  }
  if (spots.length > 0) {
    const clock = getBackupEvalClock();
    let best = spots[0];
    let bestDiff = Infinity;
    for (const sp of spots) {
      const m = String(sp.time || "").match(/^(\d{1,2}):(\d{2})/);
      if (m) {
        const spMins = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
        const diff = Math.abs(spMins - clock.minutes);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = sp;
        }
      }
    }
    return {
      lat: best.lat,
      lng: best.lng,
      cityKey: dayCityKey,
      label: `当日节点回退：${best.title}`,
      source: "spot-fallback",
    };
  }
  return {
    lat: dayCity.lat,
    lng: dayCity.lon,
    cityKey: dayCityKey,
    label: `当日城市回退：${dayCity.name}`,
    source: "city-fallback",
  };
}

function locateBackupDrawer(forceGps) {
  if (forceGps) state.backupAnchorKey = "auto";
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    state.backupGeoStatus = "浏览器不支持定位，已自动回退当日点位/城市";
    renderBackupDrawer();
    return;
  }
  if (forceGps || !state.backupGeo) {
    state.backupGeoStatus = "正在请求浏览器定位...";
    renderBackupDrawer();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.backupGeo = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: Math.round(pos.coords.accuracy || 0),
        };
        state.backupGeoStatus = "";
        renderBackupDrawer();
        if (forceGps) showToast("📡 已更新 GPS 实时定位");
      },
      () => {
        state.backupGeoStatus = "未获定位权限，已回退当日点位/城市";
        renderBackupDrawer();
        if (forceGps) showToast("无法获取 GPS，已使用当日点位排序");
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 180000 }
    );
  }
}

function openBackupDrawer() {
  const drawer = document.getElementById("backup-pool-drawer");
  if (!drawer) return;
  drawer.classList.remove("hidden");
  renderBackupDrawer();
  if (!state.backupGeo && state.backupAnchorKey === "auto") {
    locateBackupDrawer(false);
  }
}

function closeBackupDrawer() {
  const drawer = document.getElementById("backup-pool-drawer");
  if (drawer) drawer.classList.add("hidden");
}

function setBackupFilter(key, val) {
  state[key] = val;
  renderBackupDrawer();
}

function toggleBackupFilter(key) {
  state[key] = !state[key];
  renderBackupDrawer();
}

function setBackupAnchor(val) {
  state.backupAnchorKey = val || "auto";
  renderBackupDrawer();
}

function insertBackupIntoReplan(backupId) {
  const item = BACKUP_POOL.find((b) => b.id === backupId);
  if (!item) return;
  closeBackupDrawer();
  if (state.activeTab !== "itinerary") {
    state.activeTab = "itinerary";
    render({ preserveScroll: false });
  }
  openReplanModal();
  const extraInput = document.getElementById("replan-extra-spots");
  if (extraInput) {
    const cityName = (CITIES[normalizeBackupCityKey(item.cityKey)] || {}).name || "";
    const snippet = `${item.name}（${cityName ? cityName + " · " : ""}${item.hours}${item.payMethod ? " · " + item.payMethod : ""}）`;
    const prev = extraInput.value.trim();
    if (!prev) {
      extraInput.value = `想临时插入备选：${snippet}`;
    } else if (!prev.includes(item.name)) {
      extraInput.value = `${prev}；另加 ${snippet}`;
    }
    try {
      extraInput.focus();
    } catch (e) {}
  }
  showToast(`已填入「${item.name.split("（")[0]}」，点击生成即可重排融入今日行程`);
}

function renderBackupDrawer() {
  const subtitleEl = document.getElementById("backup-drawer-subtitle");
  const controlsEl = document.getElementById("backup-drawer-controls");
  const listEl = document.getElementById("backup-drawer-list");
  if (!controlsEl || !listEl) return;

  const dayObj = DAYS.find((d) => d.date === state.selectedDate) || DAYS[0];
  const anchor = resolveBackupAnchor();
  const clock = getBackupEvalClock();
  const corpusLower = collectActiveItineraryCorpus();
  const spots = getBackupDaySpotsWithCoords(dayObj);

  const cityKeysInPool = [];
  BACKUP_POOL.forEach((b) => {
    const ck = normalizeBackupCityKey(b.cityKey);
    if (!cityKeysInPool.includes(ck)) cityKeysInPool.push(ck);
  });

  if (subtitleEl) {
    const geoNote = state.backupGeoStatus ? ` · ${state.backupGeoStatus}` : "";
    subtitleEl.textContent = `${anchor.label} · ${clock.label}${geoNote}`;
  }

  const anchorOptions = [
    `<option value="auto" ${state.backupAnchorKey === "auto" ? "selected" : ""}>📡 自动（GPS 优先 → 当日点位）</option>`,
    spots.length
      ? `<optgroup label="今日行程节点 (${escapeHtml(dayObj ? dayObj.date : "")})">${spots
          .map(
            (s) =>
              `<option value="${escapeHtml(s.key)}" ${state.backupAnchorKey === s.key ? "selected" : ""}>📍 ${escapeHtml(
                (s.time ? s.time + " " : "") + s.title.slice(0, 26)
              )}</option>`
          )
          .join("")}</optgroup>`
      : "",
    `<optgroup label="切换城市基准">${cityKeysInPool
      .map((ck) => {
        const c = CITIES[ck];
        const cname = c ? c.name : ck;
        return `<option value="city:${escapeHtml(ck)}" ${state.backupAnchorKey === "city:" + ck ? "selected" : ""}>🏙️ ${escapeHtml(cname)}</option>`;
      })
      .join("")}</optgroup>`,
  ].join("");

  const catPills = ["all", "meal", "dessert", "spot"]
    .map((cat) => {
      const m = BACKUP_CATEGORY_META[cat];
      const active = state.backupCategory === cat;
      return `<button type="button" onclick="setBackupFilter('backupCategory','${cat}')" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition whitespace-nowrap ${
        active ? "bg-[#1b365d] text-white border-[#1b365d]" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
      }">${m.icon} ${m.label}</button>`;
    })
    .join("");

  const toggleBtn = (key, label, activeCls) => {
    const on = !!state[key];
    return `<button type="button" onclick="toggleBackupFilter('${key}')" class="px-2.5 py-1 rounded-full text-[11px] font-semibold border transition whitespace-nowrap ${
      on ? activeCls : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
    }">${label}</button>`;
  };

  controlsEl.innerHTML = `
    <div class="flex items-center gap-1.5">
      <select onchange="setBackupAnchor(this.value)" class="flex-1 min-w-0 text-[11px] font-medium bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1b365d]">
        ${anchorOptions}
      </select>
      <button type="button" onclick="setBackupFilter('backupScope','${state.backupScope === "city" ? "all" : "city"}')" class="shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
        state.backupScope === "city"
          ? "bg-sky-600 text-white border-sky-600"
          : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
      }">${state.backupScope === "city" ? "仅当前城市" : "全道按距"}</button>
    </div>
    <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
      ${catPills}
    </div>
    <div class="flex items-center gap-1.5 flex-wrap">
      ${toggleBtn("backupOpenNow", "🟢 此刻可能营业", "bg-emerald-600 text-white border-emerald-600")}
      ${toggleBtn("backupNoReserve", "⚡ 免预约", "bg-amber-500 text-white border-amber-500")}
      ${toggleBtn("backupCardOk", "💳 刷卡可", "bg-indigo-600 text-white border-indigo-600")}
      ${toggleBtn("backupTeammateOnly", "❤️ 双方都感兴趣", "bg-rose-500 text-white border-rose-500")}
    </div>
  `;

  let scheduledHiddenCount = 0;
  let excludedHiddenCount = 0;
  const enriched = [];
  for (const item of BACKUP_POOL) {
    const inSchedule = isBackupInActiveSchedule(item, corpusLower);
    const isExcluded = item.jiangIntent === "砍掉" || item.tier === "excluded";
    if (inSchedule) {
      scheduledHiddenCount++;
      if (!state.backupShowScheduled) continue;
    } else if (isExcluded) {
      excludedHiddenCount++;
      if (!state.backupShowExcluded) continue;
    }
    const ck = normalizeBackupCityKey(item.cityKey);
    if (state.backupScope === "city" && ck !== anchor.cityKey) continue;
    if (state.backupCategory !== "all" && item.category !== state.backupCategory) continue;
    const openInfo = evaluateBackupOpenState(item, clock);
    if (state.backupOpenNow && !openInfo.open) continue;
    const noReserve = typeof item.noReserve === "boolean" ? item.noReserve : true;
    if (state.backupNoReserve && !noReserve) continue;
    const cardOk =
      typeof item.cardOk === "boolean"
        ? item.cardOk
        : /刷卡|Visa|Master|IC|SUICA|免费/i.test(item.payMethod || "");
    if (state.backupCardOk && !cardOk) continue;
    if (state.backupTeammateOnly && !item.teammateInterested) continue;

    const distKm =
      typeof item.lat === "number" && typeof item.lng === "number"
        ? haversineKm(anchor.lat, anchor.lng, item.lat, item.lng)
        : Infinity;

    enriched.push({ item, ck, inSchedule, isExcluded, openInfo, noReserve, cardOk, distKm });
  }

  enriched.sort((a, b) => a.distKm - b.distKm);

  const cardsHtml = enriched.length
    ? enriched
        .map(({ item, ck, inSchedule, isExcluded, openInfo, noReserve, distKm }) => {
          const cityName = (CITIES[ck] && CITIES[ck].name) || ck;
          const catMeta = BACKUP_CATEGORY_META[item.category] || { label: "备选", icon: "📍" };
          const distLabel = formatDistanceKm(distKm);
          const distBadgeCls =
            distKm <= 1.2
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : distKm <= 5
              ? "bg-sky-50 text-sky-800 border-sky-200"
              : "bg-slate-100 text-slate-600 border-slate-200";
          const openBadgeCls =
            openInfo.tone === "open"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : openInfo.tone === "closed"
              ? "bg-rose-50 text-rose-700 border-rose-200"
              : "bg-slate-100 text-slate-600 border-slate-200";
          const isCashOnly = String(item.payMethod || "").includes("仅现金");
          const payBadgeCls = isCashOnly
            ? "bg-rose-50 text-rose-700 border-rose-200 font-bold"
            : "bg-slate-50 text-slate-600 border-slate-200";
          const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
            item.mapsQuery || item.name
          )}`;

          return `
            <div class="bg-white rounded-2xl p-3 border ${
              inSchedule
                ? "border-indigo-200 bg-indigo-50/30"
                : isExcluded
                ? "border-slate-200 bg-slate-50/70 opacity-85"
                : "border-slate-200"
            } shadow-sm space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1 flex-wrap mb-1">
                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">${catMeta.icon} ${catMeta.label}</span>
                    <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-[#1b365d]">${escapeHtml(cityName)}${
                      item.area ? " · " + escapeHtml(item.area.replace(/^[①②③④⑤a-z+\s]+/i, "")) : ""
                    }</span>
                    ${
                      item.tier === "A"
                        ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">A类优选</span>'
                        : ""
                    }
                    ${
                      item.teammateInterested && !isExcluded
                        ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">❤️ 双方感兴趣</span>'
                        : ""
                    }
                    ${
                      inSchedule
                        ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-600 text-white">已在正式行程</span>'
                        : ""
                    }
                    ${
                      isExcluded && !inSchedule
                        ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">已排除底稿</span>'
                        : ""
                    }
                  </div>
                  <div class="text-[13px] font-bold text-slate-900 leading-snug">${escapeHtml(item.name)}</div>
                </div>
                ${
                  distLabel
                    ? `<span class="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full border ${distBadgeCls}">📏 ${distLabel}</span>`
                    : ""
                }
              </div>

              <div class="flex items-center gap-1.5 flex-wrap text-[10px]">
                <span class="px-1.5 py-0.5 rounded-md border font-semibold ${openBadgeCls}">${escapeHtml(openInfo.badge)}</span>
                <span class="px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">🕒 ${escapeHtml(item.hours)} · ${escapeHtml(item.closedDay || "无休")}</span>
                <span class="px-1.5 py-0.5 rounded-md border ${payBadgeCls}">${isCashOnly ? "💴 " : "💳 "}${escapeHtml(item.payMethod || "")}</span>
                ${
                  item.shellfishWarn
                    ? '<span class="px-1.5 py-0.5 rounded-md bg-orange-50 border border-orange-200 text-orange-800 font-bold">🚫 含贝类注意</span>'
                    : ""
                }
                ${
                  item.alcoholWarn
                    ? '<span class="px-1.5 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-purple-800 font-bold">🍷 含酒注意</span>'
                    : ""
                }
                ${
                  !noReserve
                    ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">📅 建议预约</span>'
                    : ""
                }
                ${
                  item.price
                    ? `<span class="px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600">${escapeHtml(item.price)}</span>`
                    : ""
                }
              </div>

              <p class="text-[11px] text-slate-600 leading-relaxed">${escapeHtml(item.tip || "")}</p>

              <div class="flex items-center gap-2 pt-0.5">
                <a href="${navUrl}" target="_blank" rel="noopener" class="flex-1 text-center text-[11px] font-semibold py-1.5 px-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 transition">🗺️ Google Maps 导航 ↗</a>
                <button type="button" onclick="insertBackupIntoReplan('${escapeHtml(item.id)}')" class="flex-1 text-[11px] font-semibold py-1.5 px-2.5 rounded-xl bg-[#1b365d] hover:bg-[#152a49] text-white transition">➕ 插入今日行程</button>
              </div>
            </div>
          `;
        })
        .join("")
    : `<div class="py-10 text-center text-slate-400 space-y-2">
        <div class="text-2xl">🧭</div>
        <div class="text-xs font-semibold text-slate-600">当前筛选条件下暂无符合的弹性备选</div>
        <div class="text-[11px]">试试关闭「此刻可能营业 / 仅当前城市 / 双方都感兴趣」或放宽支付条件</div>
      </div>`;

  const footerHtml = `
    <div class="pt-1.5 pb-2 space-y-1.5 text-[11px] text-slate-500 border-t border-slate-200">
      <div>显示 <b>${enriched.length}</b> 项 · 已动态屏蔽 <b>${scheduledHiddenCount}</b> 项正式行程点位${
        excludedHiddenCount > 0 ? ` · 折叠 <b>${excludedHiddenCount}</b> 项已排除底稿` : ""
      }</div>
      <div class="flex items-center gap-3 flex-wrap">
        ${
          scheduledHiddenCount > 0
            ? `<button type="button" onclick="toggleBackupFilter('backupShowScheduled')" class="text-[#1b365d] font-semibold hover:underline">${
                state.backupShowScheduled ? "隐藏已安排项" : "查看已安排项 (" + scheduledHiddenCount + ")"
              }</button>`
            : ""
        }
        ${
          excludedHiddenCount > 0
            ? `<button type="button" onclick="toggleBackupFilter('backupShowExcluded')" class="text-slate-600 font-semibold hover:underline">${
                state.backupShowExcluded ? "隐藏已排除项" : "显示已排除项 (" + excludedHiddenCount + ")"
              }</button>`
            : ""
        }
      </div>
    </div>
  `;

  listEl.innerHTML = cardsHtml + footerHtml;
  if (window.lucide) lucide.createIcons();
}

window.selectDate = function (dateStr) {
  state.selectedDate = dateStr;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
};
window.setBookingFilter = function (filter) {
  state.bookingFilter = filter;
  render();
};
window.toggleCheck = function (id) {
  state.checkedItems[id] = !state.checkedItems[id];
  saveChecked();
  render({ preserveScroll: true, skipDateScroll: true });
};
window.copyText = copyText;
window.fetchLiveCorridorWeather = fetchLiveCorridorWeather;
window.runAiDeadlineAdvice = runAiDeadlineAdvice;
window.renderBookingsDeadlineChecker = renderBookingsDeadlineChecker;
window.runAiTransitStatus = runAiTransitStatus;
window.openReplanModal = openReplanModal;
window.locateForReplan = locateForReplan;
window.setReplanSpotStatus = setReplanSpotStatus;
window.runAiReplan = runAiReplan;
window.applyAiReplan = applyAiReplan;
window.toggleReplanFollowup = toggleReplanFollowup;
window.cancelAiReplan = cancelAiReplan;
window.resetAiTimeline = resetAiTimeline;
window.openBackupDrawer = openBackupDrawer;
window.closeBackupDrawer = closeBackupDrawer;
window.locateBackupDrawer = locateBackupDrawer;
window.setBackupFilter = setBackupFilter;
window.toggleBackupFilter = toggleBackupFilter;
window.setBackupAnchor = setBackupAnchor;
window.insertBackupIntoReplan = insertBackupIntoReplan;

document.getElementById("backup-pool-drawer")?.addEventListener("click", (ev) => {
  if (ev.target && ev.target.id === "backup-pool-drawer") closeBackupDrawer();
});
document.getElementById("btn-close-replan-modal")?.addEventListener("click", closeReplanModal);
document.getElementById("btn-ai-settings")?.addEventListener("click", () => openAiSettingsModal());
document.getElementById("btn-close-ai-modal")?.addEventListener("click", closeAiSettingsModal);
document.getElementById("btn-toggle-key-vis")?.addEventListener("click", () => {
  const inp = document.getElementById("input-gemini-key");
  const btn = document.getElementById("btn-toggle-key-vis");
  if (!inp || !btn) return;
  if (inp.type === "password") {
    inp.type = "text";
    btn.textContent = "隐藏";
  } else {
    inp.type = "password";
    btn.textContent = "显示";
  }
});
document.getElementById("btn-save-ai-key")?.addEventListener("click", () => {
  const key = document.getElementById("input-gemini-key").value.trim();
  const model = document.getElementById("select-gemini-model").value;
  state.geminiApiKey = key;
  state.geminiModel = model;
  try {
    if (key) localStorage.setItem("jp2027_gemini_key", key);
    else localStorage.removeItem("jp2027_gemini_key");
    localStorage.setItem("jp2027_gemini_model", model);
    localStorage.setItem(MODEL_MIGRATED_KEY, "1");
  } catch (e) {}
  updateAiKeyDot();
  closeAiSettingsModal();
  showToast(key ? "Gemini API 设置已保存" : "已保存（未设置密钥）");
  if (key && typeof state.pendingAiAction === "function") {
    const fn = state.pendingAiAction;
    state.pendingAiAction = null;
    fn();
  }
});
document.getElementById("btn-clear-ai-key")?.addEventListener("click", () => {
  state.geminiApiKey = "";
  state.pendingAiAction = null;
  document.getElementById("input-gemini-key").value = "";
  try {
    localStorage.removeItem("jp2027_gemini_key");
  } catch (e) {}
  updateAiKeyDot();
  showToast("已清除本地 API Key");
});
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeTab = btn.dataset.tab;
    render({ preserveScroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});
document.getElementById("btn-jump-today")?.addEventListener("click", () => {
  state.activeTab = "itinerary";
  state.selectedDate = getDefaultDate();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

try {
  updateAuthHeaderBtn();
  updateCloudIndicator();
  render();
} catch (initErr) {
  console.error("Init render error:", initErr);
  const mc = document.getElementById("main-content");
  if (mc) {
    mc.innerHTML = `<div style="margin:20px;padding:16px;background:#fff;border:1px solid #fecaca;border-radius:12px;color:#991b1b;font-size:13px;">
      <div style="font-weight:700;margin-bottom:6px;">页面初始化出错</div>
      <div style="color:#475569;margin-bottom:10px;">${String(initErr && initErr.message ? initErr.message : initErr)}</div>
      <button onclick="try{localStorage.clear();}catch(e){}location.reload();" style="padding:6px 12px;background:#1b365d;color:#fff;border:none;border-radius:8px;font-size:12px;cursor:pointer;">清除缓存并刷新</button>
    </div>`;
  }
}

try {
  if (getCloudBaseUrl()) pullAllFromCloud(true).catch(() => {});
  setInterval(() => {
    try {
      if (getCloudBaseUrl() && document.visibilityState === "visible") {
        pullAllFromCloud(true).catch(() => {});
      }
    } catch (e) {}
  }, 45000);
} catch (syncInitErr) {
  console.error("Cloud sync init error:", syncInitErr);
}

try {
  setInterval(() => {
    try {
      if (state.activeTab === "itinerary" && !state.simTimeEnabled && document.visibilityState === "visible") {
        updateTimelineNowIndicator();
      }
    } catch (e) {}
  }, 30000);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", () => {
      try {
        if (state.activeTab === "itinerary") updateTimelineNowIndicator();
      } catch (e) {}
    });
  }
} catch (tlTickErr) {}

