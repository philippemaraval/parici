import { copyTextToClipboard } from "./clipboard.js";
import { loadCurrentUserFromStorage } from "./auth.js";
import { snapshotDailyLeaderboard, formatDailyLeaderboardResult } from "./daily-leaderboard-share.js";
import { loadCanvasAvatar } from "./public/js/canvas-avatar.js";
import { avatarMarkup } from "./public/js/camino-art.js";
import { API_URL, LEADERBOARD_VISIBLE_ROWS } from "./config.js";
import { VILLE_RANK_AVATAR_DEFINITIONS } from "./rank-avatar-definitions.js";
import { fetchWithStartupRetry } from "./api-client.js";

const TITLE_THRESHOLDS_BY_MODE = {
  classique: {
    "rues-celebres": { M: 60, H: 100, V: 140, MV: 180 },
    "arrondissements-ville": { M: 60, H: 100, V: 140, MV: 180 },
    "lignes-transports-idf": { M: 60, H: 100, V: 140, MV: 180 },
    "rues-principales": { M: 50, H: 90, V: 130, MV: 170 },
    arrondissement: { M: 40, H: 80, V: 120, MV: 160 },
    ville: { M: 30, H: 70, V: 110, MV: 150 },
    monuments: { M: 40, H: 80, V: 120, MV: 160 },
    "stations-metro": { M: 40, H: 80, V: 120, MV: 160 },
  },
  marathon: {
    "rues-celebres": { M: 10, H: 20, V: 35, MV: 55 },
    "arrondissements-ville": { M: 10, H: 20, V: 35, MV: 55 },
    "lignes-transports-idf": { M: 10, H: 20, V: 35, MV: 55 },
    "rues-principales": { M: 9, H: 18, V: 30, MV: 48 },
    ville: { M: 8, H: 16, V: 28, MV: 44 },
    monuments: { M: 9, H: 18, V: 30, MV: 46 },
    "stations-metro": { M: 9, H: 18, V: 30, MV: 46 },
  },
  chrono: {
    "rues-celebres": { M: 7, H: 11, V: 16, MV: 22 },
    "arrondissements-ville": { M: 7, H: 11, V: 16, MV: 22 },
    "lignes-transports-idf": { M: 7, H: 11, V: 16, MV: 22 },
    "rues-principales": { M: 6, H: 10, V: 14, MV: 19 },
    arrondissement: { M: 5, H: 8, V: 12, MV: 16 },
    ville: { M: 4, H: 7, V: 10, MV: 14 },
    monuments: { M: 5, H: 8, V: 12, MV: 16 },
    "stations-metro": { M: 5, H: 8, V: 12, MV: 16 },
  },
};

export const TITLE_NAMES = [
  "🏛️ Préfet de Paris",
  "💪 Vrai Parigot",
  "⚓ Habitué des Quais",
  "🧒 Titi Parisien",
  "🧳 Touriste",
];

const SCORING_GAME_TYPES = ["classique", "marathon", "chrono"];
const SCORING_ZONES = ["rues-celebres", "rues-principales", "arrondissement", "monuments", "arrondissements-ville", "lignes-transports-idf"];
const SCORING_COMBO_ZONES = [...SCORING_ZONES, "ville"];

export const ZONE_LABELS = {
  ville: "Ville entière",
  "rues-principales": "Rues principales",
  "rues-celebres": "Rues célèbres",
  "arrondissements-ville": "Quartiers de la ville",
  arrondissement: "Rues par arrondissement",
  monuments: "Monuments",
  "stations-metro": "Stations de métro",
  "lignes-transports-idf": "Métro, RER et Transilien",
};

export const GAME_LABELS = {
  classique: "Classique",
  marathon: "Marathon",
  chrono: "Chrono",
  lecture: "Lecture",
};

const ZONE_ORDER = ["rues-celebres", "rues-principales", "arrondissement", "ville", "monuments", "stations-metro", "arrondissements-ville", "lignes-transports-idf"];
const GAME_ORDER = ["classique", "marathon", "chrono", "lecture"];

export function buildArrondissementMarathonThresholds(maxItems) {
  const total = Math.max(1, parseInt(maxItems, 10) || 55);
  const titi = Math.min(total, Math.max(1, Math.ceil(0.1 * total)));
  const habitue = Math.min(total, Math.max(titi + 1, Math.ceil(0.2 * total)));
  const vrai = Math.min(total, Math.max(habitue + 1, Math.ceil(0.35 * total)));
  const maire = Math.min(total, Math.max(vrai + 1, Math.ceil(0.55 * total)));
  return { M: titi, H: habitue, V: vrai, MV: maire };
}

export function getTitleThresholds(mode, gameType = "classique", maxItems = 0) {
  const modeThresholds = TITLE_THRESHOLDS_BY_MODE[gameType] || TITLE_THRESHOLDS_BY_MODE.classique;
  if (gameType === "marathon" && mode === "arrondissement") {
    return buildArrondissementMarathonThresholds(maxItems);
  }

  return (
    modeThresholds[mode] ||
    modeThresholds.arrondissement ||
    TITLE_THRESHOLDS_BY_MODE.classique[mode] ||
    TITLE_THRESHOLDS_BY_MODE.classique.arrondissement
  );
}

export function getTitleScoreValue(highScore, bestItemsCorrect, gameType = "classique") {
  if (gameType === "classique") {
    return parseFloat(highScore) || 0;
  }
  const parsedItems = parseFloat(bestItemsCorrect);
  return Number.isFinite(parsedItems) ? parsedItems : parseFloat(highScore) || 0;
}

export function getGlobalRankLevelForTitleIndex(titleIndex) {
  const parsed = parseInt(titleIndex, 10);
  return Math.max(0, 4 - (isNaN(parsed) ? 4 : parsed));
}

function getGlobalRankTitleFromLevel(level) {
  return level >= 4
    ? TITLE_NAMES[0]
    : level >= 3
      ? TITLE_NAMES[1]
      : level >= 2
        ? TITLE_NAMES[2]
        : level >= 1
          ? TITLE_NAMES[3]
          : TITLE_NAMES[4];
}

function buildScoringComboMap(userStats) {
  const combos = new Map();
  (userStats?.modes || []).forEach((modeStats) => {
    if (!modeStats || !SCORING_GAME_TYPES.includes(modeStats.game_type) || !SCORING_COMBO_ZONES.includes(modeStats.mode)) {
      return;
    }
    combos.set(`${modeStats.mode}|${modeStats.game_type}`, modeStats);
  });
  return combos;
}

export function hasReachedGlobalRank(userStats, rankLetter) {
  const combos = buildScoringComboMap(userStats);
  return SCORING_GAME_TYPES.every((gameType) =>
    SCORING_ZONES.every((zoneMode) => {
      const combo = combos.get(`${zoneMode}|${gameType}`);
      if (!combo) {
        return false;
      }

      const thresholds = getTitleThresholds(zoneMode, gameType, combo.best_items_total || 0);
      const scoreValue = getTitleScoreValue(combo.high_score, combo.best_items_correct, gameType);
      return typeof thresholds?.[rankLetter] === "number" && scoreValue >= thresholds[rankLetter];
    }),
  );
}

function getGlobalRankLevel(userStats) {
  return hasReachedGlobalRank(userStats, "MV")
    ? 4
    : hasReachedGlobalRank(userStats, "V")
      ? 3
      : hasReachedGlobalRank(userStats, "H")
        ? 2
        : hasReachedGlobalRank(userStats, "M")
          ? 1
          : 0;
}

export function getGlobalRankMeta(userStats) {
  const level = getGlobalRankLevel(userStats);
  return { level, title: getGlobalRankTitleFromLevel(level) };
}

export function hasReachedVilleRank(userStats, rankLetter) {
  const combos = buildScoringComboMap(userStats);
  return SCORING_GAME_TYPES.every((gameType) => {
    const combo = combos.get(`ville|${gameType}`);
    if (!combo) {
      return false;
    }
    const thresholds = getTitleThresholds("ville", gameType, combo.best_items_total || 0);
    const scoreValue = getTitleScoreValue(combo.high_score, combo.best_items_correct, gameType);
    return typeof thresholds?.[rankLetter] === "number" && scoreValue >= thresholds[rankLetter];
  });
}

export function hasReachedVilleRankInAnyMode(userStats, rankLetter) {
  const combos = buildScoringComboMap(userStats);
  return SCORING_GAME_TYPES.some((gameType) => {
    const combo = combos.get(`ville|${gameType}`);
    if (!combo) {
      return false;
    }
    const thresholds = getTitleThresholds("ville", gameType, combo.best_items_total || 0);
    const scoreValue = getTitleScoreValue(combo.high_score, combo.best_items_correct, gameType);
    return typeof thresholds?.[rankLetter] === "number" && scoreValue >= thresholds[rankLetter];
  });
}

export const AVATAR_UNLOCKS = [
  { emoji: "👤", reqScore: 0, reqTitleIdx: 4 },
  { emoji: "🧑", reqScore: 0, reqTitleIdx: 4 },
  { emoji: "👧", reqScore: 0, reqTitleIdx: 4 },

  { emoji: "🧒", reqScore: 50, reqTitleIdx: 3 },
  { emoji: "🛴", reqScore: 50, reqTitleIdx: 3 },
  { emoji: "🍕", reqScore: 50, reqTitleIdx: 3 },

  { emoji: "⚓", reqScore: 80, reqTitleIdx: 2 },
  { emoji: "🐟", reqScore: 80, reqTitleIdx: 2 },
  { emoji: "⛵", reqScore: 80, reqTitleIdx: 2 },
  { emoji: "🌊", reqScore: 80, reqTitleIdx: 2 },

  { emoji: "💪", reqScore: 120, reqTitleIdx: 1 },
  { emoji: "☀️", reqScore: 120, reqTitleIdx: 1 },
  { emoji: "🏖️", reqScore: 120, reqTitleIdx: 1 },
  { emoji: "😎", reqScore: 120, reqTitleIdx: 1 },

  { emoji: "🏛️", reqScore: 150, reqTitleIdx: 0 },
  { emoji: "🦅", reqScore: 150, reqTitleIdx: 0, desc: "Gabian" },
  { emoji: "⚽", reqScore: 150, reqTitleIdx: 0 },
  { emoji: "👑", reqScore: 150, reqTitleIdx: 0 },

  ...VILLE_RANK_AVATAR_DEFINITIONS.map(({ emoji, name, desc, rankLetter }) => ({
    emoji,
    name,
    desc,
    check: (userStats) => hasReachedVilleRankInAnyMode(userStats, rankLetter),
  })),
];

export function getPlayerTitle(score, zoneMode, gameType = "classique", itemsTotal = 0, itemsCorrect = null) {
  const thresholds = getTitleThresholds(zoneMode, gameType, itemsTotal);
  const scoreValue = getTitleScoreValue(score, itemsCorrect, gameType);
  return scoreValue >= thresholds.MV
    ? TITLE_NAMES[0]
    : scoreValue >= thresholds.V
      ? TITLE_NAMES[1]
      : scoreValue >= thresholds.H
        ? TITLE_NAMES[2]
        : scoreValue >= thresholds.M
          ? TITLE_NAMES[3]
          : TITLE_NAMES[4];
}

function hasLeaderboardRows(boards) {
  return Object.values(boards || {}).some((rows) => Array.isArray(rows) && rows.length > 0);
}

function appendTextCell(row, value, className = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  cell.textContent = String(value ?? "");
  row.appendChild(cell);
  return cell;
}

function appendPlayerCell(row, {
  avatar = "👤",
  username = "Anonyme",
  meta = "",
  badge = null,
} = {}) {
  const viewer = getCurrentShareUsername();
  if (viewer !== "Anonyme" && String(username).trim() === viewer) row.classList.add("leaderboard-current-player");
  const cell = document.createElement("td");
  const avatarElement = document.createElement("span");
  avatarElement.className = "leaderboard-avatar";
  avatarElement.innerHTML = avatarMarkup(avatar);
  cell.appendChild(avatarElement);
  cell.appendChild(document.createTextNode(String(username || "Anonyme")));

  if (badge) {
    const badgeElement = document.createElement("span");
    badgeElement.textContent = badge.text;
    if (badge.title) {
      badgeElement.title = badge.title;
      badgeElement.setAttribute("aria-label", badge.title);
    }
    cell.appendChild(document.createTextNode(" "));
    cell.appendChild(badgeElement);
  }

  if (meta) {
    cell.appendChild(document.createElement("br"));
    const metaElement = document.createElement("small");
    metaElement.className = "leaderboard-player-meta";
    metaElement.textContent = String(meta);
    cell.appendChild(metaElement);
  }

  row.appendChild(cell);
  return cell;
}

function appendZoneLeaderboards(rootElement, boards) {
  const boardKeys = Object.keys(boards || {});
  const groupedByZone = {};

  boardKeys.forEach((key) => {
    const [zoneMode, gameType, arrondissementNameOrNull] = key.split("|");
    const rows = boards[key];
    if (!rows || rows.length === 0) {
      return;
    }
    if (!groupedByZone[zoneMode]) {
      groupedByZone[zoneMode] = {};
    }
    if (!groupedByZone[zoneMode][gameType]) {
      groupedByZone[zoneMode][gameType] = [];
    }
    groupedByZone[zoneMode][gameType].push({ arrondissementName: arrondissementNameOrNull || null, rows });
  });

  ZONE_ORDER.forEach((zoneMode) => {
    if (!groupedByZone[zoneMode]) {
      return;
    }

    const groupedByGameType = groupedByZone[zoneMode];
    const zoneDetails = document.createElement("details");
    zoneDetails.className = "leaderboard-zone-details";
    const zoneSummary = document.createElement("summary");
    zoneSummary.innerHTML = `<span class="leaderboard-zone-title">${ZONE_LABELS[zoneMode] || zoneMode}</span>`;
    zoneDetails.appendChild(zoneSummary);

    const zoneContent = document.createElement("div");
    zoneContent.className = "leaderboard-zone-content";

    GAME_ORDER.forEach((gameType) => {
      if (!groupedByGameType[gameType]) {
        return;
      }

      const sections = groupedByGameType[gameType];
      const modeContainer = document.createElement("div");
      modeContainer.className = "leaderboard-mode-container";

      const modeTitle = document.createElement("h4");
      modeTitle.className = "leaderboard-mode-title";
      modeTitle.textContent = GAME_LABELS[gameType] || gameType;
      modeContainer.appendChild(modeTitle);

      sections.sort((left, right) => {
        const leftName = left.arrondissementName || "";
        const rightName = right.arrondissementName || "";
        const leftNumber = Number.parseInt(leftName.match(/^\d{1,2}/)?.[0], 10);
        const rightNumber = Number.parseInt(rightName.match(/^\d{1,2}/)?.[0], 10);
        if (Number.isFinite(leftNumber) && Number.isFinite(rightNumber)) {
          return leftNumber - rightNumber;
        }
        if (Number.isFinite(leftNumber)) return -1;
        if (Number.isFinite(rightNumber)) return 1;
        return leftName.localeCompare(rightName, "fr", {
          numeric: true,
          sensitivity: "base",
        });
      });

      sections.forEach((sectionData) => {
        const isArrondissementSection = zoneMode === "arrondissement" && sectionData.arrondissementName && sectionData.arrondissementName !== "unknown";
        const section = document.createElement(isArrondissementSection ? "details" : "div");
        section.className = "leaderboard-section";

        if (isArrondissementSection) {
          const arrondissementSummary = document.createElement("summary");
          arrondissementSummary.className = "leaderboard-arrondissement-title";
          arrondissementSummary.textContent = sectionData.arrondissementName;
          section.appendChild(arrondissementSummary);
        }

        const table = document.createElement("table");
        table.className = "leaderboard-table";
        table.dataset.zone = zoneMode; table.dataset.game = gameType; table.dataset.arrondissement = sectionData.arrondissementName || ""; table.dataset.period = rootElement.dataset.period || "all";
        const thead = document.createElement("thead");
        const foundColumnLabel =
          zoneMode === "stations-metro"
            ? "Stations trouvées"
            : zoneMode === "arrondissements-ville"
            ? "Quartiers trouvés"
            : zoneMode === "monuments"
              ? "Monuments trouvés"
              : "Rues trouvées";
        let header = "<tr><th>#</th><th>Joueur</th>";
        header += gameType === "classique" ? "<th>Score</th>" : `<th>${foundColumnLabel}</th>`;
        if (gameType === "marathon") {
          header += "<th>Max zone</th>";
        }
        if (gameType === "chrono") {
          header += "<th>Temps</th>";
        }
        header += "</tr>";
        thead.innerHTML = header;
        table.appendChild(thead);

        const visibleTbody = document.createElement("tbody");
        const hiddenTbody = document.createElement("tbody");
        hiddenTbody.className = "leaderboard-hidden-rows";
        hiddenTbody.style.display = "none";

        sectionData.rows.forEach((row, index) => {
          const tr = document.createElement("tr");
          if (index === 0) {
            tr.classList.add("leaderboard-first-place");
          }
          const rank = (index === 0 ? "🥇 " : index === 1 ? "🥈 " : index === 2 ? "🥉 " : "") || `${index + 1}`;
          const title = getPlayerTitle(
            row.high_score || 0,
            zoneMode,
            gameType,
            row.items_total || 0,
            row.items_correct || 0,
          );
          const playerAvatar = row.avatar || "👤";

          appendTextCell(tr, rank);
          appendPlayerCell(tr, {
            avatar: playerAvatar,
            username: row.username,
            meta: title,
          });
          const scoreCell =
            gameType === "classique"
              ? typeof row.high_score === "number"
                ? row.high_score.toFixed(1)
                : "-"
              : `${row.items_correct || 0}`;
          appendTextCell(tr, scoreCell);
          if (gameType === "marathon") {
            appendTextCell(tr, row.items_total || 0);
          }
          if (gameType === "chrono") {
            appendTextCell(tr, `${(row.time_sec || 0).toFixed(1)}s`);
          }

          if (index < LEADERBOARD_VISIBLE_ROWS) {
            visibleTbody.appendChild(tr);
          } else {
            hiddenTbody.appendChild(tr);
          }
        });

        table.appendChild(visibleTbody);
        table.appendChild(hiddenTbody);
        section.appendChild(table);

        if (sectionData.rows.length > LEADERBOARD_VISIBLE_ROWS) {
          const toggleWrap = document.createElement("div");
          toggleWrap.className = "leaderboard-toggle-wrap";
          const toggleButton = document.createElement("button");
          toggleButton.className = "leaderboard-toggle-btn";
          toggleButton.textContent = "▼ Voir les autres scores";
          toggleButton.onclick = () => {
            if (hiddenTbody.style.display === "none") {
              hiddenTbody.style.display = "table-row-group";
              toggleButton.textContent = "▲ Masquer les scores";
            } else {
              hiddenTbody.style.display = "none";
              toggleButton.textContent = "▼ Voir les autres scores";
            }
          };
          toggleWrap.appendChild(toggleButton);
          section.appendChild(toggleWrap);
        }

        modeContainer.appendChild(section);
      });

      zoneContent.appendChild(modeContainer);
    });

    zoneDetails.appendChild(zoneContent);
    rootElement.appendChild(zoneDetails);
  });
}

function getCurrentMonthlyLeaderboardLabel() {
  const label = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date());
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatShortDate(dateValue) {
  if (!dateValue) {
    return "";
  }
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${dateValue}T12:00:00`));
}

function formatWeeklyDistance(value) {
  return value === null || value === undefined ? "—" : `${Math.round(value)} m`;
}

function getWeeklyRankLabel(index) {
  return index === 0 ? "🥇" : index === 1 ? "🥈" : index === 2 ? "🥉" : `${index + 1}.`;
}

function getCurrentShareUsername() {
  let username;
  try { username = loadCurrentUserFromStorage()?.username; } catch { /* Storage may be unavailable. */ }
  return String(username || document.querySelector(".user-sticker-name")?.textContent || "Anonyme").trim() || "Anonyme";
}

export function buildWeeklyLeaderboardShareText(weeklyPayload, username = getCurrentShareUsername()) {
  const rows = Array.isArray(weeklyPayload?.rows) ? weeklyPayload.rows : [];
  const playerName = String(username || "Anonyme").trim() || "Anonyme";
  const range = weeklyPayload?.weekStart && weeklyPayload?.weekEnd
    ? `Du ${formatShortDate(weeklyPayload.weekStart)} au ${formatShortDate(weeklyPayload.weekEnd)}`
    : "Cette semaine";
  const lines = [`👤 Joueur : ${playerName}`, "🏆 Parici Daily — Classement de la semaine", `📅 ${range}`, ""];

  rows.forEach((row, index) => {
    const successes = Number(row.successes) || 0;
    const attempts = Number(row.total_attempts) || 0;
    lines.push(
      `${getWeeklyRankLabel(index)} ${row.avatar || "👤"} ${row.username || "Anonyme"} — ${successes} réussite${successes > 1 ? "s" : ""} · ${attempts} essais · ${formatWeeklyDistance(row.total_distance_meters)}`,
    );
  });

  lines.push("", "À toi de jouer sur parici-ajm.pages.dev");
  return lines.join("\n");
}

async function copyWeeklyLeaderboardText(weeklyPayload) {
  const text = buildWeeklyLeaderboardShareText(weeklyPayload);
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

export async function createWeeklyLeaderboardCanvas(weeklyPayload, username = getCurrentShareUsername()) {
  const rows = Array.isArray(weeklyPayload?.rows) ? weeklyPayload.rows : [];
  const playerName = String(username || "Anonyme").trim() || "Anonyme";
  const avatarImages = await Promise.all(rows.map(row => loadCanvasAvatar(row.avatar)));
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = Math.max(1350, 470 + rows.length * 88);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const background = ctx.createLinearGradient(0, 0, 0, canvas.height);
  background.addColorStop(0, "#f2a900");
  background.addColorStop(0.38, "#4057b2");
  background.addColorStop(1, "#12297a");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "rgba(2, 6, 23, 0.72)";
  ctx.beginPath();
  ctx.roundRect(55, 55, 970, canvas.height - 110, 38);
  ctx.fill();

  ctx.textAlign = "center";
  ctx.fillStyle = "#e2e8f0";
  ctx.font = '600 25px "Nunito", "Avenir Next", sans-serif';
  ctx.fillText(`Joueur : ${playerName}`, 540, 88, 800);

  ctx.fillStyle = "#ffffff";
  ctx.font = '700 62px "Montserrat", "Avenir Next", sans-serif';
  ctx.fillText("PARICI DAILY", 540, 155);
  ctx.fillStyle = "#fde68a";
  ctx.font = '700 39px "Nunito", "Avenir Next", sans-serif';
  ctx.fillText("Classement de la semaine", 540, 215);
  ctx.fillStyle = "#e2e8f0";
  ctx.font = '500 28px "Nunito", "Avenir Next", sans-serif';
  ctx.fillText(
    `Du ${formatShortDate(weeklyPayload?.weekStart)} au ${formatShortDate(weeklyPayload?.weekEnd)}`,
    540,
    260,
  );

  rows.forEach((row, index) => {
    const y = 300 + index * 88;
    ctx.fillStyle = index < 3 ? "rgba(255,255,255,0.16)" : "rgba(15,23,42,0.55)";
    ctx.beginPath();
    ctx.roundRect(95, y, 890, 72, 18);
    ctx.fill();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = '700 30px "Nunito", "Apple Color Emoji", sans-serif';
    ctx.fillText(String(index + 1), 120, y + 47);
    if (avatarImages[index]) ctx.drawImage(avatarImages[index], 178, y + 17, 38, 38);
    const rawName = String(row.username || "Anonyme");
    const playerName = rawName;
    ctx.font = '700 28px "Nunito", "Avenir Next", sans-serif';
    ctx.fillText(playerName, 255, y + 45, 310);

    ctx.textAlign = "right";
    ctx.fillStyle = "#fde68a";
    ctx.font = '600 24px "Nunito", "Avenir Next", sans-serif';
    ctx.fillText(
      `${Number(row.successes) || 0} réuss. · ${Number(row.total_attempts) || 0} essais · ${formatWeeklyDistance(row.total_distance_meters)}`,
      955,
      y + 45,
      390,
    );
  });

  ctx.textAlign = "center";
  ctx.fillStyle = "#cbd5e1";
  ctx.font = '500 27px "Nunito", "Avenir Next", sans-serif';
  ctx.fillText("À toi de jouer sur", 540, canvas.height - 120);
  ctx.fillStyle = "#93c5fd";
  ctx.font = '700 29px "Nunito", "Avenir Next", sans-serif';
  ctx.fillText("parici-ajm.pages.dev", 540, canvas.height - 80);
  return canvas;
}

async function shareWeeklyLeaderboardImage(weeklyPayload) {
  const username = getCurrentShareUsername();
  const canvas = await createWeeklyLeaderboardCanvas(weeklyPayload, username);
  if (!canvas) throw new Error("Canvas unavailable");
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Image generation failed");
  const file = new File([blob], "parici-daily-classement-semaine.png", { type: "image/png" });

  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({
      title: "Parici Daily — Classement de la semaine",
      text: buildWeeklyLeaderboardShareText(weeklyPayload, username),
      files: [file],
    });
    return "shared";
  }
  if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "copied";
    } catch (error) {
      // Fall through to a download when image clipboard access is unavailable.
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = file.name;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
  return "downloaded";
}

function appendWeeklyDailyLeaderboard(rootElement, weeklyPayload) {
  weeklyPayload = Object.freeze({ ...weeklyPayload, rows: snapshotDailyLeaderboard(weeklyPayload?.rows) });
  const weeklyRows = weeklyPayload.rows;
  const weeklyDetails = document.createElement("details");
  weeklyDetails.className = "leaderboard-zone-details";
  weeklyDetails.open = false;

  const weeklySummary = document.createElement("summary");
  const rangeLabel =
    weeklyPayload?.weekStart && weeklyPayload?.weekEnd
      ? ` — ${formatShortDate(weeklyPayload.weekStart)} au ${formatShortDate(weeklyPayload.weekEnd)}`
      : "";
  weeklySummary.innerHTML = `<span class="leaderboard-zone-title">Classement Daily hebdomadaire${rangeLabel}</span>`;
  weeklyDetails.appendChild(weeklySummary);

  const weeklyContent = document.createElement("div");
  weeklyContent.className = "leaderboard-zone-content";

  if (weeklyRows.length === 0) {
    weeklyContent.innerHTML = "<p>Aucun score Daily cette semaine.</p>";
    weeklyDetails.appendChild(weeklyContent);
    rootElement.appendChild(weeklyDetails);
    return;
  }

  const table = document.createElement("table");
  table.className = "leaderboard-table weekly-daily-leaderboard";
  table.innerHTML = '<thead><tr><th>#</th><th>Joueur</th><th>Réussites</th><th>Essais</th><th title="Somme des meilleurs écarts quotidiens">Écart cumulé</th></tr></thead>';

  const tbody = document.createElement("tbody");
  weeklyRows.forEach((row, index) => {
    const tr = document.createElement("tr");
    if (index === 0) {
      tr.classList.add("leaderboard-first-place");
    }
    const rank = (index === 0 ? "🥇 " : index === 1 ? "🥈 " : index === 2 ? "🥉 " : "") || `${index + 1}`;
    const playerAvatar = row.avatar || "👤";
    const firstWeeklyWinnerBadge =
      row.username?.trim().toLocaleLowerCase("fr-FR") === "stban"
        ? { text: "☝️", title: "à jamais le premier" }
        : null;
    const totalDistance =
      row.total_distance_meters === null || row.total_distance_meters === undefined
        ? "—"
        : `${Math.round(row.total_distance_meters)}m`;
    appendTextCell(tr, rank);
    appendPlayerCell(tr, {
      avatar: playerAvatar,
      username: row.username,
      meta: `${row.days_played || 0} jour${row.days_played === 1 ? "" : "s"} joué${row.days_played === 1 ? "" : "s"}`,
      badge: firstWeeklyWinnerBadge,
    });
    appendTextCell(tr, row.successes || 0);
    appendTextCell(tr, row.total_attempts || 0);
    appendTextCell(tr, totalDistance);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  const modeContainer = document.createElement("div");
  modeContainer.className = "leaderboard-mode-container";
  const modeTitle = document.createElement("h4");
  modeTitle.className = "leaderboard-mode-title";
  modeTitle.textContent = "Semaine lundi-dimanche";
  modeContainer.appendChild(modeTitle);

  const section = document.createElement("div");
  section.className = "leaderboard-section";
  section.appendChild(table);
  modeContainer.appendChild(section);

  const buttons = document.createElement("div");
  buttons.className = "daily-share-buttons weekly-share-buttons";
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "btn-secondary daily-share-btn";
  copyButton.textContent = "📋 Copier le texte";
  const imageButton = document.createElement("button");
  imageButton.type = "button";
  imageButton.className = "btn-primary daily-share-btn";
  imageButton.textContent = "📸 Partager l’image";
  const status = document.createElement("p");
  status.className = "daily-share-hint weekly-share-status";
  status.setAttribute("aria-live", "polite");
  status.textContent = "Partagez le classement de la semaine en cours.";

  copyButton.addEventListener("click", async () => {
    copyButton.disabled = true;
    try {
      const copied = await copyTextToClipboard(buildWeeklyLeaderboardShareText(weeklyPayload));
      status.textContent = copied ? "Texte copié !" : "Impossible de copier le texte.";
    } catch (error) {
      status.textContent = "Impossible de copier le texte.";
    } finally {
      copyButton.disabled = false;
    }
  });
  imageButton.addEventListener("click", async () => {
    imageButton.disabled = true;
    try {
      const result = await shareWeeklyLeaderboardImage(weeklyPayload);
      status.textContent = result === "copied"
        ? "Image copiée dans le presse-papier !"
        : result === "downloaded"
          ? "Image téléchargée !"
          : "Classement partagé !";
    } catch (error) {
      if (error?.name !== "AbortError") status.textContent = "Impossible de partager l’image.";
    } finally {
      imageButton.disabled = false;
    }
  });

  buttons.append(copyButton, imageButton);
  modeContainer.append(buttons, status);
  weeklyContent.appendChild(modeContainer);
  weeklyDetails.appendChild(weeklyContent);
  rootElement.appendChild(weeklyDetails);
}

function appendWeeklyDailyPodiumLeaderboard(rootElement, podiumRows) {
  if (!Array.isArray(podiumRows) || podiumRows.length === 0) {
    return;
  }

  const details = document.createElement("details");
  details.className = "leaderboard-zone-details";
  details.open = false;

  const summary = document.createElement("summary");
  summary.innerHTML = '<span class="leaderboard-zone-title">Podiums Daily hebdomadaires — historique</span>';
  details.appendChild(summary);

  const content = document.createElement("div");
  content.className = "leaderboard-zone-content";
  const table = document.createElement("table");
  table.className = "leaderboard-table daily-podium-leaderboard";
  table.innerHTML = '<thead><tr><th>#</th><th>Joueur</th><th>Podiums</th><th title="Semaines jouées">Part.</th></tr></thead>';

  const tbody = document.createElement("tbody");
  podiumRows.forEach((row, index) => {
    const tr = document.createElement("tr");
    if (index === 0) {
      tr.classList.add("leaderboard-first-place");
    }
    const playerAvatar = row.avatar || "👤";
    appendTextCell(tr, index + 1);
    appendPlayerCell(tr, { avatar: playerAvatar, username: row.username });
    appendTextCell(
      tr,
      `🥇${row.first_places || 0} 🥈${row.second_places || 0} 🥉${row.third_places || 0}`,
      "daily-podium-counts",
    );
    appendTextCell(tr, row.weeks_played || 0);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  content.appendChild(table);
  details.appendChild(content);
  rootElement.appendChild(details);
}

function appendDailyAverageLeaderboard(rootElement, averageRows) {
  if (!Array.isArray(averageRows) || averageRows.length === 0) {
    return;
  }

  const details = document.createElement("details");
  details.className = "leaderboard-zone-details";
  details.open = false;

  const summary = document.createElement("summary");
  summary.innerHTML = '<span class="leaderboard-zone-title">Moyenne d’essais Daily — historique</span>';
  details.appendChild(summary);

  const content = document.createElement("div");
  content.className = "leaderboard-zone-content";
  const table = document.createElement("table");
  table.className = "leaderboard-table daily-average-leaderboard";
  table.innerHTML =
    '<thead><tr><th>#</th><th>Joueur</th><th title="Nombre moyen d’essais par Daily terminé (un échec vaut 8)">Moy. essais</th><th title="Daily terminés">Part.</th></tr></thead>';

  const tbody = document.createElement("tbody");
  averageRows.forEach((row, index) => {
    const tr = document.createElement("tr");
    if (index === 0) {
      tr.classList.add("leaderboard-first-place");
    }
    const playerAvatar = row.avatar || "👤";
    const averageAttempts = Number(row.average_attempts);
    const averageLabel = Number.isFinite(averageAttempts)
      ? averageAttempts.toLocaleString("fr-FR", { maximumFractionDigits: 2 })
      : "—";
    appendTextCell(tr, index + 1);
    appendPlayerCell(tr, { avatar: playerAvatar, username: row.username });
    appendTextCell(tr, averageLabel);
    appendTextCell(tr, row.participations || 0);
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  content.appendChild(table);
  details.appendChild(content);
  rootElement.appendChild(details);
}

let leaderboardRequest = 0;
export function loadAllLeaderboards() {
  const leaderboardRoot = document.getElementById("leaderboard");
  if (!leaderboardRoot) {
    return;
  }
  const request = ++leaderboardRequest;
  const requestedView = new URLSearchParams(window.location.search).get("view");
  const showDailyLeaderboards = true;
  const showCaminoLeaderboards = true;

  leaderboardRoot.innerHTML =
    '<div class="skeleton skeleton-line skeleton-line--50"></div><div class="skeleton skeleton-block"></div><div class="skeleton skeleton-block"></div>';

  const fetchLeaderboard = (path) =>
    fetchWithStartupRetry(
      `${API_URL}${path}`,
      { cache: "no-store" },
      { timeoutMs: 12000, retryDelaysMs: [1000, 2500] },
    ).then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.json();
    });

  return Promise.all([
    showCaminoLeaderboards ? fetchLeaderboard("/api/leaderboards") : Promise.resolve({}),
    showCaminoLeaderboards
      ? fetchLeaderboard("/api/leaderboards?period=month")
      : Promise.resolve({}),
    showDailyLeaderboards ? fetchLeaderboard("/api/daily/leaderboard") : Promise.resolve([]),
    showDailyLeaderboards
      ? fetchLeaderboard("/api/daily/leaderboard/weekly").catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    showDailyLeaderboards
      ? fetchLeaderboard("/api/daily/leaderboard/podiums").catch(() => [])
      : Promise.resolve([]),
    showDailyLeaderboards
      ? fetchLeaderboard("/api/daily/leaderboard/averages").catch(() => [])
      : Promise.resolve([]),
  ])
    .then(([allBoards, monthlyBoards, dailyRows, weeklyDaily, dailyPodiums, dailyAverages]) => {
      if (request !== leaderboardRequest) return;
      dailyRows = snapshotDailyLeaderboard(dailyRows);
      const snapshot = {
        date: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()),
        rows: dailyRows,
      };
      const hasAllTimeRows = hasLeaderboardRows(allBoards);
      const hasMonthlyRows = hasLeaderboardRows(monthlyBoards);
      const hasDailyRows = !!(dailyRows && dailyRows.length > 0);
      const hasWeeklyRows = Array.isArray(weeklyDaily?.rows) && weeklyDaily.rows.length > 0;
      const hasPodiumRows = Array.isArray(dailyPodiums) && dailyPodiums.length > 0;
      const hasAverageRows = Array.isArray(dailyAverages) && dailyAverages.length > 0;

      const hasVisibleDailyRows =
        showDailyLeaderboards && (hasDailyRows || hasWeeklyRows || hasPodiumRows || hasAverageRows);
      const hasVisibleCaminoRows = showCaminoLeaderboards && (hasAllTimeRows || hasMonthlyRows);
      if (!hasVisibleDailyRows && !hasVisibleCaminoRows) {
        leaderboardRoot.innerHTML = '<p class="leaderboard-empty">Le classement attend ses premiers joueurs.</p>';
        return snapshot;
      }

      leaderboardRoot.innerHTML = "";

      if (showDailyLeaderboards && hasDailyRows) {
        const dailyDetails = document.createElement("details");
        dailyDetails.className = "leaderboard-zone-details";
        dailyDetails.open = true;

        const dailySummary = document.createElement("summary");
        const todayStr = new Intl.DateTimeFormat("fr-FR", {
          day: "2-digit",
          month: "2-digit",
          year: "2-digit",
        }).format(new Date());
        dailySummary.innerHTML = `<span class="leaderboard-zone-title">Daily du ${todayStr}</span>`;
        dailyDetails.appendChild(dailySummary);

        const dailyContent = document.createElement("div");
        dailyContent.className = "leaderboard-zone-content";

        const table = document.createElement("table");
        table.className = "leaderboard-table daily-current-leaderboard";
        table.innerHTML = "<thead><tr><th>#</th><th>Joueur</th><th>Résultat</th></tr></thead>";

        const tbody = document.createElement("tbody");
        dailyRows.forEach((row, index) => {
          const tr = document.createElement("tr");
          if (index === 0) {
            tr.classList.add("leaderboard-first-place");
          }
          const rank = (index === 0 ? "🥇 " : index === 1 ? "🥈 " : index === 2 ? "🥉 " : "") || `${index + 1}`;
          const playerAvatar = row.avatar || "👤";
          const resultText = formatDailyLeaderboardResult(row);
          appendTextCell(tr, rank);
          appendPlayerCell(tr, { avatar: playerAvatar, username: row.username });
          appendTextCell(tr, resultText);
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);

        const modeContainer = document.createElement("div");
        modeContainer.className = "leaderboard-mode-container";
        const modeTitle = document.createElement("h4");
        modeTitle.className = "leaderboard-mode-title";
        modeTitle.textContent = "Défi du jour";
        modeContainer.appendChild(modeTitle);

        const section = document.createElement("div");
        section.className = "leaderboard-section";
        section.appendChild(table);
        modeContainer.appendChild(section);

        dailyContent.appendChild(modeContainer);
        dailyDetails.appendChild(dailyContent);
        leaderboardRoot.appendChild(dailyDetails);
      }

      if (showDailyLeaderboards) {
        appendWeeklyDailyLeaderboard(leaderboardRoot, weeklyDaily);
        appendWeeklyDailyPodiumLeaderboard(leaderboardRoot, dailyPodiums);
        appendDailyAverageLeaderboard(leaderboardRoot, dailyAverages);
      }

      if (showCaminoLeaderboards && hasAllTimeRows) {
        appendZoneLeaderboards(leaderboardRoot, allBoards);
      }

      if (showCaminoLeaderboards) {
        const monthlyDetails = document.createElement("details");
        monthlyDetails.className = "leaderboard-zone-details";
        monthlyDetails.open = true;
        const monthlySummary = document.createElement("summary");
        monthlySummary.innerHTML = `<span class="leaderboard-zone-title">Classement mensuel — ${getCurrentMonthlyLeaderboardLabel()}</span>`;
        monthlyDetails.appendChild(monthlySummary);

        const monthlyContent = document.createElement("div");
        monthlyContent.className = "leaderboard-zone-content";
        monthlyContent.dataset.period = "month";monthlyDetails.dataset.period="month";
        if (hasMonthlyRows) {
          appendZoneLeaderboards(monthlyContent, monthlyBoards);
        } else {
          monthlyContent.innerHTML = "<p>Aucun score ce mois-ci.</p>";
        }
        monthlyDetails.appendChild(monthlyContent);
        leaderboardRoot.appendChild(monthlyDetails);
      }

      if (!showDailyLeaderboards || !hasDailyRows) {
        const firstDetails = leaderboardRoot.querySelector("details");
        if (firstDetails) {
          firstDetails.open = true;
        }
      }
      return snapshot;
    })
    .catch((error) => {
      if (request !== leaderboardRequest) return;
      console.warn("Leaderboard indisponible :", error.message);
      leaderboardRoot.innerHTML = "<p>Classements momentanément indisponibles. Réessaie lorsque la connexion sera rétablie.</p>";
    });
}

export function loadLeaderboard() {
  loadAllLeaderboards();
}
