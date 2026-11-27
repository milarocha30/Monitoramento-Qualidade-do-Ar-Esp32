/**
 * Smart Air — Dashboard IoT (ESP32 + SGP30 + MQ-135 + ThingSpeak)
 * Interface logic, ThingSpeak integration, separated Chart.js charts & alerts
 */

// ThingSpeak API Configuration (preserved)
const CONFIG = {
  CHANNEL_ID: "3577130",
  READ_API_KEY: "86735BGSD3R77O2F",
  RESULTS_COUNT: 30,
  POLL_INTERVAL_SEC: 20,
  getAPIUrl(resultsCount = this.RESULTS_COUNT) {
    return `https://api.thingspeak.com/channels/${this.CHANNEL_ID}/feeds.json?api_key=${this.READ_API_KEY}&results=${resultsCount}`;
  },
  get API_URL() {
    return this.getAPIUrl(this.RESULTS_COUNT);
  }
};

// Classification Criteria (exact match with ESP32 firmware)
const THRESHOLDS = {
  MQ135: [0.05, 0.10, 0.20, 0.35],
  TVOC: [65, 220, 660, 2200],
  ECO2: [600, 1000, 1500, 2500],
  NAMES: ["Excelente", "Boa", "Moderada", "Ruim", "Muito ruim"]
};

// Semantic Level Metadata
const STATUS_LEVELS = [
  {
    level: 0,
    name: "Excelente",
    badgeClass: "status-level-0",
    iconBoxClass: "icon-level-0",
    iconClass: "fa-circle-check",
    barColor: "#059669",
    desc: "Os três indicadores monitorados estão dentro das faixas ideais.",
    alertClass: "",
    recTitle: "Ambiente adequado",
    recBody: "Condições internas dentro das faixas consideradas adequadas pelo sistema. Nenhuma ação corretiva é necessária.",
    recActions: [
      "Manter o monitoramento contínuo automático a cada 20 segundos.",
      "Nenhuma intervenção de ventilação necessária no momento."
    ]
  },
  {
    level: 1,
    name: "Boa",
    badgeClass: "status-level-1",
    iconBoxClass: "icon-level-1",
    iconClass: "fa-thumbs-up",
    barColor: "#0284c7",
    desc: "Qualidade do ar dentro das faixas adequadas, com leve variação em relação ao nível ideal.",
    alertClass: "",
    recTitle: "Condição satisfatória",
    recBody: "O ambiente permanece dentro das faixas consideradas adequadas pelo sistema.",
    recActions: [
      "Acompanhar variações ao longo do período caso aumente a ocupação do local.",
      "Manter a circulação natural de ar habitual."
    ]
  },
  {
    level: 2,
    name: "Moderada",
    badgeClass: "status-level-2",
    iconBoxClass: "icon-level-2",
    iconClass: "fa-circle-exclamation",
    barColor: "#d97706",
    desc: "Um ou mais indicadores entraram na faixa intermediária de atenção.",
    alertClass: "alert-banner-level-2",
    recTitle: "Acompanhamento recomendado",
    recBody: "Recomenda-se acompanhar os indicadores e observar possíveis fontes de poluentes no ambiente.",
    recActions: [
      "Observar atividades próximas aos sensores (ocupação, produtos de limpeza, odores ou vapores).",
      "Favorecer a renovação de ar abrindo janelas se os valores continuarem subindo."
    ]
  },
  {
    level: 3,
    name: "Ruim",
    badgeClass: "status-level-3",
    iconBoxClass: "icon-level-3",
    iconClass: "fa-triangle-exclamation",
    barColor: "#ea580c",
    desc: "Concentração ou variação elevada detectada em pelo menos um sensor.",
    alertClass: "alert-banner-level-3",
    recTitle: "Ventilação e verificação recomendadas",
    recBody: "Recomenda-se investigar possíveis fontes de poluição e considerar a ventilação do ambiente.",
    recActions: [
      "Abrir portas ou janelas e acionar ventilação ou exaustão, se disponível.",
      "Verificar possíveis fontes próximas (solventes, aerossóis, fumaça ou baixa renovação de ar).",
      "Acompanhar as próximas leituras para confirmar o retorno às faixas adequadas."
    ]
  },
  {
    level: 4,
    name: "Muito ruim",
    badgeClass: "status-level-4",
    iconBoxClass: "icon-level-4",
    iconClass: "fa-circle-radiation",
    barColor: "#dc2626",
    desc: "Faixa crítica atingida em pelo menos um dos indicadores monitorados.",
    alertClass: "alert-banner-level-4",
    recTitle: "Priorize ventilação imediata",
    recBody: "Recomenda-se investigar imediatamente possíveis fontes de poluição e ventilar o ambiente.",
    recActions: [
      "Promover ventilação imediata e ligar exaustores, caso existam no local.",
      "Identificar e interromper fontes ativas de gases, solventes, fumaça ou vapores.",
      "Evitar permanência prolongada no recinto fechado enquanto os níveis permanecerem críticos."
    ]
  }
];

const SENSOR_META = {
  eco2: {
    key: "eco2",
    label: "eCO2",
    fullLabel: "eCO2 (estimado SGP30)",
    unit: "ppm",
    decimals: 0,
    thresholds: THRESHOLDS.ECO2,
    rangeLabels: ["< 600 ppm", "600–999 ppm", "1000–1499 ppm", "1500–2499 ppm", "≥ 2500 ppm"],
    maxScale: 2500,
    color: "#059669",
    fill: "rgba(5, 150, 105, 0.12)"
  },
  tvoc: {
    key: "tvoc",
    label: "TVOC",
    fullLabel: "TVOC (SGP30)",
    unit: "ppb",
    decimals: 0,
    thresholds: THRESHOLDS.TVOC,
    rangeLabels: ["< 65 ppb", "65–219 ppb", "220–659 ppb", "660–2199 ppb", "≥ 2200 ppb"],
    maxScale: 2200,
    color: "#0284c7",
    fill: "rgba(2, 132, 199, 0.12)"
  },
  mq135: {
    key: "mq135",
    label: "MQ-135 ΔV",
    fullLabel: "MQ-135 (ΔV)",
    unit: "V",
    decimals: 3,
    thresholds: THRESHOLDS.MQ135,
    rangeLabels: ["< 0,05 V", "0,05–0,09 V", "0,10–0,19 V", "0,20–0,34 V", "≥ 0,35 V"],
    maxScale: 0.35,
    color: "#0d9488",
    fill: "rgba(13, 148, 136, 0.12)"
  }
};

// Application State
const state = {
  feeds: [],
  channelInfo: null,
  lastUpdated: null,
  sampleWindow: CONFIG.RESULTS_COUNT,
  countdown: CONFIG.POLL_INTERVAL_SEC,
  timerInterval: null,
  activeTab: "dashboard",
  soundEnabled: true,
  isLoading: false,
  historyFilter: "all",
  historySortDesc: true,
  alertsFilter: "all",
  charts: {
    eco2: null,
    tvoc: null,
    mq135: null
  },
  audioContext: null
};

// ============================================================================
// DATA PARSING & CLASSIFICATION HELPERS
// ============================================================================

function parseNullableFloat(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parseNullableInt(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (trimmed === "") return null;
  const num = parseInt(trimmed, 10);
  return Number.isFinite(num) ? num : null;
}

function calculateLevel(value, limits) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  for (let i = 0; i < 4; i++) {
    if (value < limits[i]) return i;
  }
  return 4;
}

function parseFeedEntry(feed) {
  const eco2 = parseNullableFloat(feed.field1);
  const tvoc = parseNullableFloat(feed.field2);
  const mq135 = parseNullableFloat(feed.field3);
  const alertRaw = parseNullableInt(feed.field4);
  const field5Raw = parseNullableInt(feed.field5);

  const lvlEco2 = calculateLevel(eco2, THRESHOLDS.ECO2);
  const lvlTvoc = calculateLevel(tvoc, THRESHOLDS.TVOC);
  const lvlMq135 = calculateLevel(mq135, THRESHOLDS.MQ135);

  let generalLevel = null;
  if (field5Raw !== null && field5Raw >= 0 && field5Raw <= 4) {
    generalLevel = field5Raw;
  } else {
    const availableLevels = [lvlEco2, lvlTvoc, lvlMq135].filter(l => l !== null);
    if (availableLevels.length > 0) {
      generalLevel = Math.max(...availableLevels);
    }
  }

  const parsedDate = feed.created_at ? new Date(feed.created_at) : null;
  const createdAt = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

  return {
    entryId: feed.entry_id ?? "--",
    createdAt,
    eco2,
    tvoc,
    mq135,
    levels: {
      eco2: lvlEco2,
      tvoc: lvlTvoc,
      mq135: lvlMq135
    },
    alertFlag: alertRaw === 1 ? 1 : 0,
    generalLevel
  };
}

function formatSensorValue(key, value) {
  if (value === null || value === undefined || Number.isNaN(value)) return "--";
  const meta = SENSOR_META[key];
  if (!meta) return String(value);
  return meta.decimals === 0 ? String(Math.round(value)) : value.toFixed(meta.decimals);
}

function formatTime(date) {
  if (!date) return "--:--:--";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function formatShortTime(date) {
  if (!date) return "--:--";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function formatDate(date) {
  if (!date) return "--/--/----";
  return date.toLocaleDateString("pt-BR");
}

function formatDateTime(date) {
  if (!date) return "Data indisponível";
  return `${formatDate(date)} às ${formatTime(date)}`;
}

function formatRelativeTime(date) {
  if (!date) return "agora";
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 10) return "agora";
  if (diffSec < 60) return `há ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  return `há ${Math.floor(diffHours / 24)}d`;
}

function getSensorDrivers(feed) {
  if (!feed) return [];
  const candidates = [
    { key: "eco2", level: feed.levels.eco2, value: feed.eco2 },
    { key: "tvoc", level: feed.levels.tvoc, value: feed.tvoc },
    { key: "mq135", level: feed.levels.mq135, value: feed.mq135 }
  ].filter(item => item.level !== null && item.value !== null);

  if (candidates.length === 0) return [];
  const maxLevel = Math.max(...candidates.map(c => c.level));
  return candidates.filter(c => c.level === maxLevel).map(c => ({
    ...c,
    meta: SENSOR_META[c.key],
    formatted: `${formatSensorValue(c.key, c.value)} ${SENSOR_META[c.key].unit}`,
    levelName: STATUS_LEVELS[c.level]?.name ?? ""
  }));
}

// ============================================================================
// AUDIO ALERT SYNTH (Preserved Web Audio API)
// ============================================================================

function playAlertBeep() {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!state.audioContext) {
      state.audioContext = new AudioCtx();
    }
    if (state.audioContext.state === "suspended") {
      state.audioContext.resume().catch(() => {});
    }
    if (state.audioContext.state !== "running") return;

    const osc = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(880, state.audioContext.currentTime);
    osc.frequency.exponentialRampToValueAtTime(440, state.audioContext.currentTime + 0.3);

    gain.gain.setValueAtTime(0.18, state.audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, state.audioContext.currentTime + 0.3);

    osc.connect(gain);
    gain.connect(state.audioContext.destination);

    osc.start();
    osc.stop(state.audioContext.currentTime + 0.3);
  } catch (e) {
    console.debug("AudioContext notice:", e);
  }
}

// ============================================================================
// NAVIGATION & FILTERS
// ============================================================================

function switchTab(tabId) {
  state.activeTab = tabId;
  const tabs = ["dashboard", "history", "alerts"];

  tabs.forEach(tab => {
    const view = document.getElementById(`view-${tab}`);
    const btn = document.getElementById(`tab-${tab}`);
    const btnMobile = document.getElementById(`tab-${tab}-mobile`);
    const isActive = tab === tabId;

    if (view) view.classList.toggle("hidden", !isActive);
    if (btn) {
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }
    if (btnMobile) {
      btnMobile.classList.toggle("active", isActive);
      btnMobile.setAttribute("aria-selected", String(isActive));
    }
  });

  if (tabId === "dashboard") {
    Object.values(state.charts).forEach(chart => {
      if (chart) chart.resize();
    });
  }
}

function setSampleWindow(count) {
  if (state.sampleWindow === count) return;
  state.sampleWindow = count;

  document.querySelectorAll(".period-filter-btn").forEach(btn => {
    const btnCount = Number(btn.getAttribute("data-results"));
    btn.classList.toggle("active", btnCount === count);
  });

  fetchThingSpeakData();
}

// ============================================================================
// SPARKLINES & PROGRESS COLORS
// ============================================================================

function getBarColorClass(level) {
  switch (level) {
    case 0: return "bg-emerald-600";
    case 1: return "bg-sky-600";
    case 2: return "bg-amber-500";
    case 3: return "bg-orange-600";
    case 4: return "bg-red-600";
    default: return "bg-slate-300";
  }
}

function renderSparkline(sensorKey, feeds) {
  const meta = SENSOR_META[sensorKey];
  const lineEl = document.getElementById(`sparkline-${sensorKey}-line`);
  const areaEl = document.getElementById(`sparkline-${sensorKey}-area`);
  const trendBox = document.getElementById(`trend-${sensorKey}-box`);
  const trendVal = document.getElementById(`trend-${sensorKey}-val`);
  const trendIcon = document.getElementById(`trend-${sensorKey}-icon`);

  const validValues = feeds.map(f => f[sensorKey]).filter(v => v !== null && !Number.isNaN(v));

  if (validValues.length < 2) {
    if (lineEl) lineEl.setAttribute("d", "");
    if (areaEl) areaEl.setAttribute("d", "");
    if (trendVal) trendVal.textContent = "Sem base";
    if (trendIcon) trendIcon.className = "fa-solid fa-minus text-[10px]";
    if (trendBox) trendBox.className = "trend-chip trend-neutral";
    return;
  }

  const width = 100;
  const height = 30;
  const padding = 3;
  const min = Math.min(...validValues);
  const max = Math.max(...validValues);
  const range = max - min === 0 ? 1 : max - min;

  const points = validValues.map((val, idx) => {
    const x = (idx / (validValues.length - 1)) * width;
    const y = max === min
      ? height / 2
      : height - padding - ((val - min) / range) * (height - padding * 2);
    return { x: x.toFixed(1), y: y.toFixed(1) };
  });

  const linePath = points.reduce((acc, pt, idx) => {
    return idx === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`;
  }, "");
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;

  if (lineEl) {
    lineEl.setAttribute("d", linePath);
    lineEl.setAttribute("stroke", meta.color);
  }
  if (areaEl) {
    areaEl.setAttribute("d", areaPath);
    areaEl.setAttribute("fill", meta.fill);
  }

  if (trendVal && trendIcon && trendBox) {
    const last = validValues[validValues.length - 1];
    const prev = validValues[validValues.length - 2];
    const delta = last - prev;
    const epsilon = meta.decimals === 3 ? 0.002 : 1;

    if (Math.abs(delta) < epsilon) {
      trendVal.textContent = "Estável";
      trendIcon.className = "fa-solid fa-arrow-right text-[10px]";
      trendBox.className = "trend-chip trend-neutral";
    } else if (delta > 0) {
      trendVal.textContent = `+${delta.toFixed(meta.decimals)} ${meta.unit}`;
      trendIcon.className = "fa-solid fa-arrow-trend-up text-[10px]";
      trendBox.className = "trend-chip trend-up";
    } else {
      trendVal.textContent = `${delta.toFixed(meta.decimals)} ${meta.unit}`;
      trendIcon.className = "fa-solid fa-arrow-trend-down text-[10px]";
      trendBox.className = "trend-chip trend-down";
    }
  }
}

// ============================================================================
// SEPARATED CHART.JS CHARTS (eCO2, TVOC, MQ-135)
// ============================================================================

function createSingleChart(canvasId, meta, suggestedMin = 0) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return null;

  const ctx = canvas.getContext("2d");

  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: `${meta.label} (${meta.unit})`,
          data: [],
          borderColor: meta.color,
          backgroundColor: meta.fill,
          borderWidth: 2,
          pointBackgroundColor: meta.color,
          pointBorderColor: "#ffffff",
          pointBorderWidth: 1.5,
          pointRadius: 2.5,
          pointHoverRadius: 5,
          fill: true,
          tension: 0.25,
          spanGaps: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#ffffff",
          titleColor: "#0f172a",
          bodyColor: "#334155",
          borderColor: "#cbd5e1",
          borderWidth: 1,
          padding: 10,
          cornerRadius: 8,
          displayColors: true,
          callbacks: {
            title(items) {
              if (!items.length) return "";
              const idx = items[0].dataIndex;
              const feed = state.feeds[idx];
              return feed?.createdAt ? formatDateTime(feed.createdAt) : items[0].label;
            },
            label(context) {
              const val = context.parsed.y;
              if (val === null || val === undefined || Number.isNaN(val)) {
                return ` ${meta.label}: Indisponível`;
              }
              const formatted = meta.decimals === 0 ? Math.round(val) : val.toFixed(meta.decimals);
              const lvl = calculateLevel(val, meta.thresholds);
              const statusName = lvl !== null ? THRESHOLDS.NAMES[lvl] : "--";
              return ` ${meta.label}: ${formatted} ${meta.unit} (${statusName})`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false
          },
          border: {
            color: "#e2e8f0"
          },
          ticks: {
            color: "#64748b",
            font: { family: "Inter", size: 10 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 6
          }
        },
        y: {
          suggestedMin,
          beginAtZero: suggestedMin === 0,
          title: {
            display: true,
            text: meta.unit,
            color: "#64748b",
            font: { family: "Inter", size: 10, weight: "600" }
          },
          grid: {
            color: "#f1f5f9"
          },
          border: {
            display: false
          },
          ticks: {
            color: "#64748b",
            font: { family: "Inter", size: 10 },
            maxTicksLimit: 6,
            callback(value) {
              return meta.decimals === 3 ? Number(value).toFixed(2) : value;
            }
          }
        }
      }
    }
  });
}

function initCharts() {
  state.charts.eco2 = createSingleChart("chartEco2", SENSOR_META.eco2, 400);
  state.charts.tvoc = createSingleChart("chartTvoc", SENSOR_META.tvoc, 0);
  state.charts.mq135 = createSingleChart("chartMq135", SENSOR_META.mq135, 0);
}

function updateChartStat(sensorKey, values) {
  const el = document.getElementById(`chart-stat-${sensorKey}`);
  if (!el) return;
  const valid = values.filter(v => v !== null && !Number.isNaN(v));
  if (valid.length === 0) {
    el.textContent = "Sem dados";
    return;
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
  const meta = SENSOR_META[sensorKey];
  const fmt = v => (meta.decimals === 0 ? Math.round(v) : v.toFixed(meta.decimals));
  el.textContent = `Méd: ${fmt(avg)} · Máx: ${fmt(max)} ${meta.unit}`;
}

function updateCharts(feeds) {
  const loader = document.getElementById("chart-loader");
  const summaryEl = document.getElementById("charts-period-summary");

  if (!feeds || feeds.length === 0) {
    if (summaryEl) summaryEl.textContent = "Nenhuma medição disponível no período selecionado.";
    Object.values(state.charts).forEach(chart => {
      if (!chart) return;
      chart.data.labels = [];
      chart.data.datasets[0].data = [];
      chart.update();
    });
    updateChartStat("eco2", []);
    updateChartStat("tvoc", []);
    updateChartStat("mq135", []);
    if (loader) loader.classList.add("hidden");
    return;
  }

  const labels = feeds.map(f => formatShortTime(f.createdAt));
  const eco2Series = feeds.map(f => f.eco2);
  const tvocSeries = feeds.map(f => f.tvoc);
  const mq135Series = feeds.map(f => f.mq135);

  const firstDate = feeds[0].createdAt;
  const lastDate = feeds[feeds.length - 1].createdAt;
  if (summaryEl) {
    if (firstDate && lastDate) {
      summaryEl.textContent = `${feeds.length} leituras de ${formatDate(firstDate)} ${formatShortTime(firstDate)} até ${formatDate(lastDate)} ${formatShortTime(lastDate)}`;
    } else {
      summaryEl.textContent = `${feeds.length} leituras carregadas do canal ThingSpeak #${CONFIG.CHANNEL_ID}`;
    }
  }

  const seriesMap = {
    eco2: eco2Series,
    tvoc: tvocSeries,
    mq135: mq135Series
  };

  Object.entries(seriesMap).forEach(([key, data]) => {
    const chart = state.charts[key];
    if (chart) {
      chart.data.labels = labels;
      chart.data.datasets[0].data = data;
      chart.update();
    }
    updateChartStat(key, data);
  });

  if (loader) loader.classList.add("hidden");
}

// ============================================================================
// UI RENDERING: DASHBOARD, SENSORS, HARDWARE, HISTORY & ALERTS
// ============================================================================

function updateSensorCard(sensorKey, latest, allFeeds, driverKeys) {
  const meta = SENSOR_META[sensorKey];
  const value = latest ? latest[sensorKey] : null;
  const level = latest ? latest.levels[sensorKey] : null;

  const valEl = document.getElementById(`val-${sensorKey}`);
  const badgeEl = document.getElementById(`status-${sensorKey}-badge`);
  const progEl = document.getElementById(`prog-${sensorKey}`);
  const rangeEl = document.getElementById(`range-${sensorKey}-text`);
  const driverTag = document.getElementById(`${sensorKey}-driver-tag`);

  if (valEl) valEl.textContent = formatSensorValue(sensorKey, value);

  if (badgeEl) {
    if (level !== null && STATUS_LEVELS[level]) {
      const st = STATUS_LEVELS[level];
      badgeEl.innerHTML = `<i class="fa-solid ${st.iconClass} text-[10px]" aria-hidden="true"></i><span>${st.name}</span>`;
      badgeEl.className = `status-badge ${st.badgeClass}`;
    } else {
      badgeEl.textContent = "Indisponível";
      badgeEl.className = "status-badge status-neutral";
    }
  }

  if (progEl) {
    if (value !== null && level !== null) {
      const pct = Math.min(100, Math.max(4, (value / meta.maxScale) * 100));
      progEl.style.width = `${pct}%`;
      progEl.className = `h-full rounded-full transition-all duration-300 ${getBarColorClass(level)}`;
    } else {
      progEl.style.width = "0%";
      progEl.className = "h-full rounded-full bg-slate-300";
    }
  }

  if (rangeEl) {
    rangeEl.textContent = level !== null
      ? `Faixa ${STATUS_LEVELS[level].name}: ${meta.rangeLabels[level]}`
      : "Faixa: indisponível";
  }

  if (driverTag) {
    const showDriver = latest && latest.generalLevel !== null && latest.generalLevel >= 2 && driverKeys.includes(sensorKey);
    driverTag.classList.toggle("hidden", !showDriver);
  }

  renderSparkline(sensorKey, allFeeds);
}

function updateHardwareStatus(latest) {
  const connDot = document.getElementById("hw-conn-dot");
  const connText = document.getElementById("hw-conn-text");

  const level = latest ? latest.generalLevel : null;
  const isGreen = level !== null && level < 2;
  const isYellow = level !== null && level >= 2 && level < 3;
  const isRed = level !== null && level >= 3;

  if (connDot && connText) {
    if (latest) {
      connDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-600";
      connText.textContent = "Telemetria ativa (20s)";
    } else {
      connDot.className = "w-1.5 h-1.5 rounded-full bg-slate-400";
      connText.textContent = "Sem sinal";
    }
  }

  const leds = [
    {
      card: "hw-card-green",
      dot: "hw-led-green",
      state: "hw-led-green-state",
      active: isGreen,
      cardOnClass: "is-on-green",
      dotOnClass: "led-active-green"
    },
    {
      card: "hw-card-yellow",
      dot: "hw-led-yellow",
      state: "hw-led-yellow-state",
      active: isYellow,
      cardOnClass: "is-on-yellow",
      dotOnClass: "led-active-yellow"
    },
    {
      card: "hw-card-red",
      dot: "hw-led-red",
      state: "hw-led-red-state",
      active: isRed,
      cardOnClass: "is-on-red",
      dotOnClass: "led-active-red"
    }
  ];

  leds.forEach(led => {
    const cardEl = document.getElementById(led.card);
    const dotEl = document.getElementById(led.dot);
    const stateEl = document.getElementById(led.state);

    if (cardEl) cardEl.className = led.active ? `led-tile ${led.cardOnClass}` : "led-tile";
    if (dotEl) dotEl.className = led.active ? `led-dot ${led.dotOnClass}` : "led-dot";
    if (stateEl) stateEl.textContent = led.active ? "Aceso" : "Apagado";
  });
}

function resetDashboardEmpty() {
  const genText = document.getElementById("general-status-text");
  const genBadge = document.getElementById("general-status-badge");
  const genDesc = document.getElementById("general-status-desc");
  const genIconBox = document.getElementById("general-status-icon-box");
  const genIcon = document.getElementById("general-status-icon");
  const genLevelNum = document.getElementById("general-level-number");
  const driverText = document.getElementById("driver-text");
  const dtEl = document.getElementById("last-updated-datetime");
  const headerLastEl = document.getElementById("header-last-update");
  const recTitle = document.getElementById("recommendation-title");
  const recText = document.getElementById("recommendation-text");
  const recActions = document.getElementById("recommendation-actions");
  const badgeAlert = document.getElementById("status-alert-badge");
  const globalBanner = document.getElementById("global-alert-banner");

  if (genText) genText.textContent = "Sem dados";
  if (genBadge) {
    genBadge.textContent = "Indisponível";
    genBadge.className = "status-badge status-neutral";
  }
  if (genDesc) genDesc.textContent = "Nenhuma medição disponível para exibição no momento.";
  if (genIconBox) genIconBox.className = "w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-100 text-slate-500 border border-slate-200 flex items-center justify-center shrink-0";
  if (genIcon) genIcon.className = "fa-solid fa-circle-minus text-2xl";
  if (genLevelNum) genLevelNum.textContent = "Nível -- de 4";
  if (driverText) driverText.textContent = "Aguardando novas leituras dos sensores.";
  if (dtEl) dtEl.textContent = "--/--/---- --:--:--";
  if (headerLastEl) headerLastEl.textContent = "--:--";
  if (recTitle) recTitle.textContent = "Sem leitura recente";
  if (recText) recText.textContent = "As orientações serão exibidas assim que novas medições forem recebidas.";
  if (recActions) recActions.innerHTML = "";
  if (badgeAlert) {
    badgeAlert.textContent = "Indisponível";
    badgeAlert.className = "status-badge status-neutral";
  }
  if (globalBanner) globalBanner.classList.add("hidden");

  for (let i = 0; i <= 4; i++) {
    const tierEl = document.getElementById(`scale-step-${i}`);
    const barEl = document.getElementById(`bar-step-${i}`);
    if (tierEl) tierEl.classList.remove("is-current");
    if (barEl) barEl.style.backgroundColor = "#e2e8f0";
  }

  updateHardwareStatus(null);
  updateSensorCard("eco2", null, [], []);
  updateSensorCard("tvoc", null, [], []);
  updateSensorCard("mq135", null, [], []);
}

function updateDashboardUI(latest, allFeeds) {
  if (!latest) return;

  const hasGeneral = latest.generalLevel !== null && STATUS_LEVELS[latest.generalLevel];
  const meta = hasGeneral ? STATUS_LEVELS[latest.generalLevel] : null;
  const drivers = getSensorDrivers(latest);
  const driverKeys = drivers.map(d => d.key);

  // 1. Overview Hero Card
  const genText = document.getElementById("general-status-text");
  const genBadge = document.getElementById("general-status-badge");
  const genDesc = document.getElementById("general-status-desc");
  const genIconBox = document.getElementById("general-status-icon-box");
  const genIcon = document.getElementById("general-status-icon");
  const genLevelNum = document.getElementById("general-level-number");
  const driverText = document.getElementById("driver-text");
  const driverIcon = document.getElementById("driver-icon");

  if (meta) {
    if (genText) genText.textContent = meta.name;
    if (genBadge) {
      genBadge.innerHTML = `<i class="fa-solid ${meta.iconClass} text-[11px]" aria-hidden="true"></i><span>Nível ${meta.level}</span>`;
      genBadge.className = `status-badge ${meta.badgeClass}`;
    }
    if (genDesc) genDesc.textContent = meta.desc;
    if (genIconBox) genIconBox.className = `w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`;
    if (genIcon) genIcon.className = `fa-solid ${meta.iconClass} text-2xl`;
    if (genLevelNum) genLevelNum.textContent = `Nível ${meta.level} de 4`;
  } else {
    if (genText) genText.textContent = "Indisponível";
    if (genBadge) {
      genBadge.textContent = "Sem classificação";
      genBadge.className = "status-badge status-neutral";
    }
    if (genDesc) genDesc.textContent = "A última entrada recebida não possui medições válidas dos sensores.";
    if (genIconBox) genIconBox.className = "w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-100 text-slate-500 border border-slate-200 flex items-center justify-center shrink-0";
    if (genIcon) genIcon.className = "fa-solid fa-circle-question text-2xl";
    if (genLevelNum) genLevelNum.textContent = "Nível -- de 4";
  }

  // Driver summary (Question #3: Which sensor is most concerning?)
  if (driverText && driverIcon) {
    if (drivers.length === 0) {
      driverText.textContent = "Sem leituras válidas de sensores nesta entrada.";
      driverIcon.className = "fa-solid fa-circle-info text-slate-500 mt-0.5 sm:mt-0 shrink-0";
    } else if (latest.generalLevel === 0) {
      driverText.textContent = "Todos os três indicadores (eCO2, TVOC e MQ-135 ΔV) estão na faixa Excelente.";
      driverIcon.className = "fa-solid fa-circle-check text-emerald-600 mt-0.5 sm:mt-0 shrink-0";
    } else {
      const driverSummary = drivers.map(d => `${d.meta.label} (${d.formatted})`).join(" e ");
      if (latest.generalLevel === 1) {
        driverText.textContent = `Classificação definida por ${driverSummary} na faixa Boa; demais sensores em faixa Excelente ou Boa.`;
        driverIcon.className = "fa-solid fa-magnifying-glass-chart text-sky-600 mt-0.5 sm:mt-0 shrink-0";
      } else {
        driverText.textContent = `Indicador mais preocupante no momento: ${driverSummary} — faixa ${meta ? meta.name : "de atenção"}.`;
        driverIcon.className = "fa-solid fa-triangle-exclamation text-amber-600 mt-0.5 sm:mt-0 shrink-0";
      }
    }
  }

  // 2. 5-Tier Visual Scale
  for (let i = 0; i <= 4; i++) {
    const tierEl = document.getElementById(`scale-step-${i}`);
    const barEl = document.getElementById(`bar-step-${i}`);
    const isReached = hasGeneral && i <= latest.generalLevel;
    const isCurrent = hasGeneral && i === latest.generalLevel;

    if (tierEl) tierEl.classList.toggle("is-current", isCurrent);
    if (barEl) {
      barEl.style.backgroundColor = isReached ? STATUS_LEVELS[i].barColor : "#e2e8f0";
      barEl.style.color = STATUS_LEVELS[i].barColor;
    }
  }

  // 3. Last Updated Timestamps
  const dtEl = document.getElementById("last-updated-datetime");
  const headerLastEl = document.getElementById("header-last-update");
  if (dtEl) dtEl.textContent = latest.createdAt ? `${formatDate(latest.createdAt)} ${formatTime(latest.createdAt)}` : "Indisponível";
  if (headerLastEl) headerLastEl.textContent = latest.createdAt ? formatShortTime(latest.createdAt) : "--:--";

  // 4. Contextual Recommendations Card
  const recTitle = document.getElementById("recommendation-title");
  const recText = document.getElementById("recommendation-text");
  const recActions = document.getElementById("recommendation-actions");
  const badgeAlert = document.getElementById("status-alert-badge");
  const isAlertActive = latest.alertFlag === 1 || (latest.generalLevel !== null && latest.generalLevel >= 2);

  if (meta) {
    if (recTitle) recTitle.textContent = meta.recTitle;
    if (recText) recText.textContent = meta.recBody;
    if (recActions) {
      recActions.innerHTML = meta.recActions.map(action => `
        <li class="flex items-start gap-2">
          <i class="fa-solid fa-circle-dot text-[9px] ${meta.textClass} mt-1.5 shrink-0" aria-hidden="true"></i>
          <span>${action}</span>
        </li>
      `).join("");
    }
  }

  if (badgeAlert) {
    if (isAlertActive) {
      badgeAlert.innerHTML = `<i class="fa-solid fa-bell text-[10px]" aria-hidden="true"></i><span>Alerta ativo</span>`;
      badgeAlert.className = `status-badge ${meta ? meta.badgeClass : "status-level-2"}`;
    } else {
      badgeAlert.innerHTML = `<i class="fa-solid fa-check text-[10px]" aria-hidden="true"></i><span>Sem alerta</span>`;
      badgeAlert.className = "status-badge status-level-0";
    }
  }

  // 5. Hardware LEDs Mirror
  updateHardwareStatus(latest);

  // 6. Individual Sensor Cards
  updateSensorCard("eco2", latest, allFeeds, driverKeys);
  updateSensorCard("tvoc", latest, allFeeds, driverKeys);
  updateSensorCard("mq135", latest, allFeeds, driverKeys);

  // 7. Global Alert Banner & Audible Beep
  const globalBanner = document.getElementById("global-alert-banner");
  const bannerBadge = document.getElementById("alert-banner-badge");
  const bannerTitle = document.getElementById("alert-banner-title");
  const bannerMsg = document.getElementById("alert-banner-message");
  const bannerIconBox = document.getElementById("alert-banner-icon-box");
  const bannerIcon = document.getElementById("alert-banner-icon");
  const bannerElapsed = document.getElementById("alert-banner-elapsed");

  if (isAlertActive) {
    playAlertBeep();

    const bannerLevel = meta && meta.level >= 2 ? meta : STATUS_LEVELS[2];
    const metricsSummary = [
      `eCO2: ${formatSensorValue("eco2", latest.eco2)} ppm`,
      `TVOC: ${formatSensorValue("tvoc", latest.tvoc)} ppb`,
      `MQ-135 ΔV: ${formatSensorValue("mq135", latest.mq135)} V`
    ].join(" · ");

    if (globalBanner) {
      globalBanner.className = `rounded-xl p-4 sm:p-5 transition-all ${bannerLevel.alertClass}`;
      globalBanner.classList.remove("hidden");
    }
    if (bannerTitle) bannerTitle.textContent = `Atenção: Qualidade do ar ${bannerLevel.name}`;
    if (bannerBadge) {
      bannerBadge.innerHTML = `<i class="fa-solid ${bannerLevel.iconClass} text-[10px]" aria-hidden="true"></i><span>${bannerLevel.name}</span>`;
      bannerBadge.className = `status-badge ${bannerLevel.badgeClass}`;
    }
    if (bannerIconBox) bannerIconBox.className = `w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${bannerLevel.iconBoxClass}`;
    if (bannerIcon) bannerIcon.className = `fa-solid ${bannerLevel.iconClass} text-lg`;
    if (bannerMsg) {
      const driverNote = drivers.length > 0
        ? `Principal indicador: ${drivers.map(d => `${d.meta.label} (${d.formatted})`).join(" e ")}. `
        : "";
      bannerMsg.textContent = `${driverNote}${bannerLevel.recBody} (${metricsSummary})`;
    }
    if (bannerElapsed) {
      bannerElapsed.textContent = formatRelativeTime(latest.createdAt);
    }
  } else if (globalBanner) {
    globalBanner.classList.add("hidden");
  }

  // 8. Secondary Views
  updateHistoryTab(allFeeds);
  updateAlertsTab(allFeeds);
}

// ============================================================================
// HISTORY TAB
// ============================================================================

function updateHistoryTab(feeds) {
  if (!feeds) return;

  const total = feeds.length;
  const validEco2 = feeds.map(f => f.eco2).filter(v => v !== null);
  const validTvoc = feeds.map(f => f.tvoc).filter(v => v !== null);
  const avgEco2 = validEco2.length > 0 ? Math.round(validEco2.reduce((a, b) => a + b, 0) / validEco2.length) : null;
  const peakTvoc = validTvoc.length > 0 ? Math.round(Math.max(...validTvoc)) : null;
  const alertCount = feeds.filter(f => f.alertFlag === 1 || (f.generalLevel !== null && f.generalLevel >= 2)).length;

  const elTotal = document.getElementById("hist-total-samples");
  const elAvg = document.getElementById("hist-avg-eco2");
  const elPeak = document.getElementById("hist-peak-tvoc");
  const elAlert = document.getElementById("hist-alert-count");
  const historyBadge = document.getElementById("history-badge");

  if (elTotal) elTotal.textContent = total;
  if (elAvg) elAvg.textContent = avgEco2 !== null ? avgEco2 : "--";
  if (elPeak) elPeak.textContent = peakTvoc !== null ? peakTvoc : "--";
  if (elAlert) elAlert.textContent = alertCount;
  if (historyBadge) historyBadge.textContent = total;

  // Update Alerts count badges in header
  ["alerts-count-badge", "alerts-count-badge-mobile"].forEach(id => {
    const badge = document.getElementById(id);
    if (!badge) return;
    badge.textContent = alertCount;
    badge.className = alertCount > 0 ? "nav-count-badge has-alerts" : "nav-count-badge";
  });

  const tbody = document.getElementById("history-table-body");
  if (!tbody) return;

  let filtered = feeds.filter(feed => {
    const f = state.historyFilter;
    if (f === "all") return true;
    if (f === "adequate") return feed.generalLevel !== null && feed.generalLevel < 2 && feed.alertFlag === 0;
    if (f === "alert") return feed.alertFlag === 1 || (feed.generalLevel !== null && feed.generalLevel >= 2);
    return String(feed.generalLevel) === f;
  });

  if (state.historySortDesc) {
    filtered = [...filtered].reverse();
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="py-10 text-center text-slate-500 text-xs">
          Nenhuma medição encontrada para o filtro selecionado.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(feed => {
    const meta = feed.generalLevel !== null ? STATUS_LEVELS[feed.generalLevel] : null;
    const isAlert = feed.alertFlag === 1 || (feed.generalLevel !== null && feed.generalLevel >= 2);

    const statusBadge = meta
      ? `<span class="status-badge ${meta.badgeClass}"><i class="fa-solid ${meta.iconClass} text-[10px]" aria-hidden="true"></i><span>${meta.name}</span></span>`
      : `<span class="status-badge status-neutral">Indisponível</span>`;

    const alertCell = isAlert
      ? `<span class="status-badge status-level-2">Alerta (${feed.alertFlag})</span>`
      : `<span class="status-badge status-neutral">Normal (${feed.alertFlag})</span>`;

    return `
      <tr class="${isAlert ? "bg-amber-50/40" : ""}">
        <td class="py-3 px-4 font-medium text-slate-500 tabular-nums">#${feed.entryId}</td>
        <td class="py-3 px-4 text-slate-700 whitespace-nowrap tabular-nums">
          ${formatDate(feed.createdAt)} <span class="text-slate-400 ml-1">${formatTime(feed.createdAt)}</span>
        </td>
        <td class="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">${formatSensorValue("eco2", feed.eco2)}</td>
        <td class="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">${formatSensorValue("tvoc", feed.tvoc)}</td>
        <td class="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">${formatSensorValue("mq135", feed.mq135)}</td>
        <td class="py-3 px-4">${alertCell}</td>
        <td class="py-3 px-4">${statusBadge}</td>
      </tr>
    `;
  }).join("");
}

// ============================================================================
// ALERTS TAB
// ============================================================================

function updateAlertsTab(feeds) {
  if (!feeds) return;

  const allAlerts = feeds
    .filter(f => f.alertFlag === 1 || (f.generalLevel !== null && f.generalLevel >= 2))
    .reverse();

  const filteredAlerts = allAlerts.filter(f => {
    if (state.alertsFilter === "all") return true;
    return String(f.generalLevel) === state.alertsFilter;
  });

  const summaryTag = document.getElementById("alerts-summary-tag");
  if (summaryTag) {
    if (allAlerts.length > 0) {
      summaryTag.textContent = `${allAlerts.length} ocorrência(s)`;
      summaryTag.className = "status-badge status-level-2";
    } else {
      summaryTag.textContent = "Sem ocorrências";
      summaryTag.className = "status-badge status-level-0";
    }
  }

  const listEl = document.getElementById("alerts-log-list");
  if (!listEl) return;

  if (allAlerts.length === 0) {
    listEl.innerHTML = `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
        <i class="fa-solid fa-circle-check text-emerald-600 text-2xl mb-2" aria-hidden="true"></i>
        <p class="text-sm font-semibold text-slate-900">Nenhum alerta nas últimas ${feeds.length} medições</p>
        <p class="text-xs text-slate-500 mt-1">Todas as leituras analisadas permaneceram em níveis Excelente ou Boa.</p>
      </div>
    `;
    return;
  }

  if (filteredAlerts.length === 0) {
    listEl.innerHTML = `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
        Nenhuma ocorrência encontrada para o filtro de gravidade selecionado.
      </div>
    `;
    return;
  }

  listEl.innerHTML = filteredAlerts.map(feed => {
    const level = feed.generalLevel !== null && feed.generalLevel >= 2 ? feed.generalLevel : 2;
    const meta = STATUS_LEVELS[level];
    const elevatedSensors = [
      feed.levels.eco2 !== null && feed.levels.eco2 >= 2
        ? { label: "eCO2", value: `${formatSensorValue("eco2", feed.eco2)} ppm`, level: feed.levels.eco2 }
        : null,
      feed.levels.tvoc !== null && feed.levels.tvoc >= 2
        ? { label: "TVOC", value: `${formatSensorValue("tvoc", feed.tvoc)} ppb`, level: feed.levels.tvoc }
        : null,
      feed.levels.mq135 !== null && feed.levels.mq135 >= 2
        ? { label: "MQ-135 ΔV", value: `${formatSensorValue("mq135", feed.mq135)} V`, level: feed.levels.mq135 }
        : null
    ].filter(Boolean);

    const relatedText = elevatedSensors.length > 0
      ? elevatedSensors.map(s => `${s.label} (${s.value})`).join(", ")
      : "Gatilho de alerta (Field 4 = 1)";

    const explanation = elevatedSensors.length > 0
      ? `Indicador(es) acima do limite adequado: ${relatedText}. ${meta.recBody}`
      : `Alerta sinalizado pelo dispositivo (Field 4 = 1). ${meta.recBody}`;

    return `
      <article class="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="status-badge ${meta.badgeClass}">
              <i class="fa-solid ${meta.iconClass} text-[10px]" aria-hidden="true"></i>
              <span>${meta.name}</span>
            </span>
            <span class="text-xs font-semibold text-slate-700">${relatedText}</span>
            <span class="text-[11px] text-slate-400 tabular-nums">#${feed.entryId}</span>
          </div>
          <div class="text-xs text-slate-500 tabular-nums">
            ${formatDate(feed.createdAt)} · ${formatTime(feed.createdAt)}
          </div>
        </div>

        <p class="text-xs text-slate-600 leading-relaxed">${explanation}</p>

        <div class="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500 tabular-nums border-t border-slate-100">
          <span>eCO2: <strong class="text-slate-800">${formatSensorValue("eco2", feed.eco2)} ppm</strong></span>
          <span>TVOC: <strong class="text-slate-800">${formatSensorValue("tvoc", feed.tvoc)} ppb</strong></span>
          <span>MQ-135 ΔV: <strong class="text-slate-800">${formatSensorValue("mq135", feed.mq135)} V</strong></span>
        </div>
      </article>
    `;
  }).join("");
}

// ============================================================================
// CSV EXPORT (Preserved, handles null cleanly)
// ============================================================================

function exportToCSV() {
  if (!state.feeds || state.feeds.length === 0) {
    alert("Nenhum dado disponível para exportação.");
    return;
  }

  const headers = [
    "ID",
    "Data/Hora (ISO)",
    "Data",
    "Hora",
    "eCO2 (ppm)",
    "TVOC (ppb)",
    "MQ-135 (Delta V)",
    "Alerta (Field4)",
    "Nivel Geral",
    "Classificacao"
  ];

  const rows = state.feeds.map(f => [
    f.entryId,
    f.createdAt ? f.createdAt.toISOString() : "",
    formatDate(f.createdAt),
    formatTime(f.createdAt),
    f.eco2 !== null ? f.eco2 : "",
    f.tvoc !== null ? f.tvoc : "",
    f.mq135 !== null ? f.mq135.toFixed(3) : "",
    f.alertFlag,
    f.generalLevel !== null ? f.generalLevel : "",
    f.generalLevel !== null ? (THRESHOLDS.NAMES[f.generalLevel] || "") : ""
  ]);

  const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `smart-air-telemetria-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// CONNECTION STATE & THINGSPEAK POLLING (20s)
// ============================================================================

function setDataNotice(visible, title = "", message = "", isError = false) {
  const banner = document.getElementById("data-state-banner");
  const titleEl = document.getElementById("data-state-title");
  const msgEl = document.getElementById("data-state-message");
  const iconBox = document.getElementById("data-state-icon-box");
  const icon = document.getElementById("data-state-icon");

  if (!banner) return;
  banner.classList.toggle("hidden", !visible);
  if (!visible) return;

  if (titleEl) titleEl.textContent = title;
  if (msgEl) msgEl.textContent = message;
  if (iconBox) {
    iconBox.className = isError
      ? "w-9 h-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0"
      : "w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0";
  }
  if (icon) {
    icon.className = isError
      ? "fa-solid fa-triangle-exclamation text-sm"
      : "fa-solid fa-circle-info text-sm";
  }
}

function setConnectionIndicator(status) {
  const statusDot = document.getElementById("status-dot");
  const pingIndicator = document.getElementById("ping-indicator");
  const connLabel = document.getElementById("connection-label");

  if (status === "connected") {
    if (statusDot) statusDot.className = "relative inline-flex rounded-full h-2 w-2 bg-emerald-600";
    if (pingIndicator) pingIndicator.className = "animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60";
    if (connLabel) connLabel.textContent = "Conectado";
  } else if (status === "error") {
    if (statusDot) statusDot.className = "relative inline-flex rounded-full h-2 w-2 bg-amber-500";
    if (pingIndicator) pingIndicator.className = "hidden";
    if (connLabel) connLabel.textContent = "Falha na conexão";
  } else {
    if (statusDot) statusDot.className = "relative inline-flex rounded-full h-2 w-2 bg-slate-400";
    if (pingIndicator) pingIndicator.className = "hidden";
    if (connLabel) connLabel.textContent = "Conectando";
  }
}

async function fetchThingSpeakData() {
  if (state.isLoading) return;
  state.isLoading = true;

  const refreshIcon = document.getElementById("refresh-icon");
  if (refreshIcon) refreshIcon.classList.add("fa-spin");

  try {
    const response = await fetch(CONFIG.getAPIUrl(state.sampleWindow));
    if (!response.ok) {
      throw new Error(`Erro HTTP ${response.status}: ${response.statusText}`);
    }

    const data = await response.json();
    state.channelInfo = data.channel || null;

    if (data.feeds && Array.isArray(data.feeds) && data.feeds.length > 0) {
      state.feeds = data.feeds.map(parseFeedEntry);
      state.lastUpdated = new Date();

      setConnectionIndicator("connected");
      setDataNotice(false);

      updateCharts(state.feeds);
      const latestFeed = state.feeds[state.feeds.length - 1];
      updateDashboardUI(latestFeed, state.feeds);
    } else {
      state.feeds = [];
      setConnectionIndicator("connected");
      setDataNotice(
        true,
        "Sem medições disponíveis",
        "O canal ThingSpeak respondeu, mas não retornou registros para esta consulta.",
        false
      );
      resetDashboardEmpty();
      updateCharts([]);
      updateHistoryTab([]);
      updateAlertsTab([]);
    }
  } catch (err) {
    console.error("[Smart Air] Erro ao buscar telemetria do ThingSpeak:", err);
    setConnectionIndicator("error");
    setDataNotice(
      true,
      "Não foi possível atualizar os dados do ThingSpeak",
      state.feeds.length > 0
        ? "Exibindo a última telemetria carregada. Nova tentativa automática em até 20 segundos."
        : "Verifique a conexão com a internet ou a disponibilidade da API ThingSpeak.",
      true
    );
    const loader = document.getElementById("chart-loader");
    if (loader) loader.classList.add("hidden");
  } finally {
    state.isLoading = false;
    if (refreshIcon) refreshIcon.classList.remove("fa-spin");
    state.countdown = CONFIG.POLL_INTERVAL_SEC;
    const timerEl = document.getElementById("countdown-timer");
    if (timerEl) timerEl.textContent = `${state.countdown}s`;
  }
}

function startPollingTimer() {
  if (state.timerInterval) clearInterval(state.timerInterval);

  state.countdown = CONFIG.POLL_INTERVAL_SEC;
  const timerEl = document.getElementById("countdown-timer");

  state.timerInterval = setInterval(() => {
    state.countdown--;
    if (timerEl) {
      timerEl.textContent = `${Math.max(0, state.countdown)}s`;
    }

    const bannerElapsed = document.getElementById("alert-banner-elapsed");
    if (bannerElapsed && state.feeds.length > 0) {
      const latest = state.feeds[state.feeds.length - 1];
      if (latest.createdAt) {
        bannerElapsed.textContent = formatRelativeTime(latest.createdAt);
      }
    }

    if (state.countdown <= 0) {
      fetchThingSpeakData();
    }
  }, 1000);
}

// ============================================================================
// INITIALIZATION
// ============================================================================

document.addEventListener("DOMContentLoaded", () => {
  initCharts();

  const btnRefresh = document.getElementById("btn-refresh");
  if (btnRefresh) {
    btnRefresh.addEventListener("click", () => {
      fetchThingSpeakData();
    });
  }

  const btnSound = document.getElementById("btn-sound-toggle");
  const soundIcon = document.getElementById("sound-icon");
  if (btnSound && soundIcon) {
    btnSound.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      btnSound.setAttribute("aria-pressed", String(state.soundEnabled));
      if (state.soundEnabled) {
        soundIcon.className = "fa-solid fa-volume-high text-xs";
        btnSound.className = "inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-1";
        btnSound.title = "Alertas sonoros ativados";
        playAlertBeep();
      } else {
        soundIcon.className = "fa-solid fa-volume-xmark text-xs text-slate-400";
        btnSound.className = "inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-500 transition focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-1";
        btnSound.title = "Alertas sonoros desativados";
      }
    });
  }

  const btnExport = document.getElementById("btn-export-csv");
  if (btnExport) {
    btnExport.addEventListener("click", exportToCSV);
  }

  const historyLevelFilter = document.getElementById("history-level-filter");
  if (historyLevelFilter) {
    historyLevelFilter.addEventListener("change", e => {
      state.historyFilter = e.target.value;
      updateHistoryTab(state.feeds);
    });
  }

  const btnHistorySort = document.getElementById("btn-history-sort");
  const historySortLabel = document.getElementById("history-sort-label");
  if (btnHistorySort) {
    btnHistorySort.addEventListener("click", () => {
      state.historySortDesc = !state.historySortDesc;
      if (historySortLabel) {
        historySortLabel.textContent = state.historySortDesc ? "Mais recentes" : "Mais antigas";
      }
      const icon = btnHistorySort.querySelector("i");
      if (icon) {
        icon.className = state.historySortDesc
          ? "fa-solid fa-arrow-down-wide-short text-slate-500"
          : "fa-solid fa-arrow-up-short-wide text-slate-500";
      }
      updateHistoryTab(state.feeds);
    });
  }

  const alertsLevelFilter = document.getElementById("alerts-level-filter");
  if (alertsLevelFilter) {
    alertsLevelFilter.addEventListener("change", e => {
      state.alertsFilter = e.target.value;
      updateAlertsTab(state.feeds);
    });
  }

  fetchThingSpeakData();
  startPollingTimer();
});
