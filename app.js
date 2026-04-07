const COINGECKO_SIMPLE_PRICE_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd";
const COINGECKO_MARKET_CHART_DAILY_URL =
  "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=180&interval=daily";

const BTC_HOLDINGS = 717_131;
const CASH_USD = 2.25e9;
const LIABILITIES_USD = 10.6e9;

const STORAGE_KEY = "btc_nav_daily_v1";

function formatUsd(value, { compact = false } = {}) {
  if (!Number.isFinite(value)) return "—";
  const nf = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
    notation: compact ? "compact" : "standard",
  });
  return nf.format(value);
}

function formatNumber(value, { maxFrac = 2 } = {}) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits: maxFrac,
  }).format(value);
}

function utcDayKey(date = new Date()) {
  // Daily frequency should be unambiguous across timezones.
  return date.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}

function dateKeyFromUnixMs(ms) {
  return new Date(ms).toISOString().slice(0, 10); // UTC day
}

function computeNavUsd(btcPriceUsd) {
  return BTC_HOLDINGS * btcPriceUsd + CASH_USD - LIABILITIES_USD;
}

function loadSeries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p) =>
          p &&
          typeof p.date === "string" &&
          Number.isFinite(p.btcPriceUsd) &&
          Number.isFinite(p.navUsd)
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}

function saveSeries(series) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(series));
}

function upsertTodayPoint(series, point) {
  const idx = series.findIndex((p) => p.date === point.date);
  if (idx >= 0) series[idx] = point;
  else series.push(point);
  series.sort((a, b) => a.date.localeCompare(b.date));
  return series;
}

async function fetchBtcPriceUsd() {
  const res = await fetch(COINGECKO_SIMPLE_PRICE_URL, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }
  const data = await res.json();
  const price = data?.bitcoin?.usd;
  if (!Number.isFinite(price)) {
    throw new Error("Unexpected API response: missing bitcoin.usd");
  }
  return price;
}

async function fetchBtcHistoryDaily180d() {
  const res = await fetch(COINGECKO_MARKET_CHART_DAILY_URL, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }
  const data = await res.json();
  const prices = data?.prices;
  if (!Array.isArray(prices)) {
    throw new Error("Unexpected API response: missing prices[]");
  }

  // prices: [ [timestamp_ms, price], ... ]
  const byDate = new Map();
  for (const entry of prices) {
    const ts = entry?.[0];
    const price = entry?.[1];
    if (!Number.isFinite(ts) || !Number.isFinite(price)) continue;
    const date = dateKeyFromUnixMs(ts);
    // If API returns multiple points for a day, keep the latest.
    byDate.set(date, price);
  }

  const points = [...byDate.entries()]
    .map(([date, btcPriceUsd]) => ({
      date,
      btcPriceUsd,
      navUsd: computeNavUsd(btcPriceUsd),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return points;
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function seriesToCsv(series) {
  const header = ["date_utc", "btc_price_usd", "nav_usd"];
  const rows = series.map((p) => [
    p.date,
    String(p.btcPriceUsd),
    String(p.navUsd),
  ]);
  return [header, ...rows].map((r) => r.join(",")).join("\n") + "\n";
}

function renderTable(series) {
  const tbody = document.getElementById("historyTbody");
  tbody.innerHTML = "";

  if (series.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 3;
    td.className = "subtle";
    td.textContent = "尚無資料。按「更新今天資料」建立第一筆。";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const p of [...series].reverse()) {
    const tr = document.createElement("tr");

    const tdDate = document.createElement("td");
    tdDate.textContent = p.date;

    const tdPrice = document.createElement("td");
    tdPrice.className = "right";
    tdPrice.textContent = formatUsd(p.btcPriceUsd);

    const tdNav = document.createElement("td");
    tdNav.className = "right";
    tdNav.textContent = formatUsd(p.navUsd, { compact: false });

    tr.appendChild(tdDate);
    tr.appendChild(tdPrice);
    tr.appendChild(tdNav);
    tbody.appendChild(tr);
  }
}

function buildChartConfig({ labels, navData, btcData, showBtc }) {
  const gridColor = "rgba(255,255,255,0.08)";
  const tickColor = "rgba(255,255,255,0.70)";

  const datasets = [
    {
      label: "NAV (USD)",
      data: navData,
      borderColor: "rgba(124,92,255,0.95)",
      backgroundColor: "rgba(124,92,255,0.20)",
      tension: 0.25,
      pointRadius: 2.8,
      pointHoverRadius: 5,
      fill: true,
      yAxisID: "yNav",
    },
  ];

  if (showBtc) {
    datasets.push({
      label: "BTC Price (USD)",
      data: btcData,
      borderColor: "rgba(49,210,255,0.92)",
      backgroundColor: "rgba(49,210,255,0.12)",
      tension: 0.25,
      pointRadius: 2.2,
      pointHoverRadius: 5,
      fill: false,
      yAxisID: "yBtc",
    });
  }

  return {
    type: "line",
    data: {
      labels,
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: tickColor },
        },
        tooltip: {
          callbacks: {
            label(ctx) {
              const v = ctx.parsed?.y;
              if (!Number.isFinite(v)) return `${ctx.dataset.label}: —`;
              return `${ctx.dataset.label}: ${formatUsd(v)}`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks: { color: tickColor, maxRotation: 0, autoSkip: true },
          grid: { color: gridColor },
        },
        yNav: {
          position: "left",
          ticks: {
            color: tickColor,
            callback: (v) => formatUsd(v, { compact: true }),
          },
          grid: { color: gridColor },
        },
        yBtc: {
          display: showBtc,
          position: "right",
          ticks: {
            color: tickColor,
            callback: (v) => formatUsd(v, { compact: true }),
          },
          grid: { drawOnChartArea: false },
        },
      },
    },
  };
}

let navChart = null;

function renderChart(series, { showBtc }) {
  const canvas = document.getElementById("navChart");
  const labels = series.map((p) => p.date);
  const navData = series.map((p) => p.navUsd);
  const btcData = series.map((p) => p.btcPriceUsd);

  const config = buildChartConfig({ labels, navData, btcData, showBtc });

  if (navChart) {
    navChart.destroy();
  }
  navChart = new Chart(canvas, config);
}

function setKpi({ btcPriceUsd, fetchedAt, navUsd, dateKey }) {
  const btcPriceEl = document.getElementById("btcPrice");
  const btcMetaEl = document.getElementById("btcPriceMeta");
  const navEl = document.getElementById("navValue");
  const navMetaEl = document.getElementById("navMeta");

  btcPriceEl.textContent = formatUsd(btcPriceUsd);
  btcMetaEl.textContent = `來源：CoinGecko｜抓取時間：${fetchedAt.toISOString()}`;

  navEl.textContent = formatUsd(navUsd);
  navMetaEl.textContent = `日期（UTC）：${dateKey}｜717,131 BTC｜Cash ${formatUsd(
    CASH_USD,
    { compact: true }
  )}｜Liabilities ${formatUsd(LIABILITIES_USD, { compact: true })}`;
}

function setSeriesMeta(series) {
  const el = document.getElementById("seriesMeta");
  if (series.length === 0) {
    el.textContent = "目前尚無資料點";
    return;
  }
  const first = series[0].date;
  const last = series[series.length - 1].date;
  el.textContent = `資料點：${series.length}｜區間：${first} → ${last}`;
}

function computePctChange(newVal, oldVal) {
  if (!Number.isFinite(newVal) || !Number.isFinite(oldVal) || oldVal === 0) {
    return null;
  }
  return ((newVal - oldVal) / oldVal) * 100;
}

function movingAverage(values, window) {
  if (values.length < window) return null;
  const slice = values.slice(values.length - window);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return sum / window;
}

function updateAiSummary(series) {
  const badgeEl = document.getElementById("aiSummaryBadge");
  const bodyEl = document.getElementById("aiSummaryBody");

  if (!series || series.length < 2) {
    badgeEl.textContent = "No active signal";
    bodyEl.textContent = "資料點太少，暫無 AI Summary。";
    return;
  }

  const closes = series.map((p) => p.btcPriceUsd);
  const last = closes[closes.length - 1];
  const prev = closes[closes.length - 2];
  const dayChange = computePctChange(last, prev);

  const weekWindow = Math.min(7, closes.length);
  const weekSlice = closes.slice(-weekWindow);
  const weekAvg =
    weekSlice.reduce((acc, v) => acc + v, 0) / weekSlice.length;
  const weekChange = computePctChange(last, weekAvg);

  // Approximate "volatility" by近 7 日高低價差百分比.
  const volWindow = Math.min(7, closes.length);
  const volSlice = closes.slice(-volWindow);
  const maxPrice = Math.max(...volSlice);
  const minPrice = Math.min(...volSlice);
  const mid = (maxPrice + minPrice) / 2;
  const rangePct =
    Number.isFinite(mid) && mid !== 0
      ? ((maxPrice - minPrice) / mid) * 100
      : null;

  // Moving average crossover: 7-day vs 30-day.
  const maShortToday = movingAverage(closes, 7);
  const maLongToday = movingAverage(closes, 30);
  let maCrossBullish = false;
  if (closes.length >= 31) {
    const closesPrev = closes.slice(0, closes.length - 1);
    const maShortPrev = movingAverage(closesPrev, 7);
    const maLongPrev = movingAverage(closesPrev, 30);
    if (
      maShortPrev !== null &&
      maLongPrev !== null &&
      maShortToday !== null &&
      maLongToday !== null &&
      maShortPrev <= maLongPrev &&
      maShortToday > maLongToday
    ) {
      maCrossBullish = true;
    }
  }

  const messages = [];
  let mainTag = "No active signal";

  if (dayChange !== null && dayChange > 5) {
    mainTag = "Strong uptrend";
    messages.push(
      "🚀 Bitcoin is in a strong uptrend. Consider bullish strategies."
    );
  } else if (dayChange !== null && dayChange < -5) {
    mainTag = "Sharp drawdown";
    messages.push(
      "⚠️ Bitcoin is dropping fast. Risk of market volatility."
    );
  }

  if (rangePct !== null) {
    if (rangePct > 5) {
      if (mainTag === "No active signal") mainTag = "High volatility";
      messages.push(
        "Bitcoin is volatile based on recent daily range. Watch the market closely."
      );
    } else if (rangePct < 2 && messages.length === 0) {
      mainTag = "Stable price";
      messages.push(
        "Bitcoin price is relatively stable. No major trend detected."
      );
    }
  }

  if (maCrossBullish) {
    mainTag = "Bullish MA crossover";
    messages.push(
      "Bullish signal detected: short-term moving average crossing above long-term trend."
    );
  }

  badgeEl.textContent = mainTag;
  if (messages.length === 0) {
    bodyEl.textContent =
      "尚未偵測到明顯趨勢或波動訊號。AI-Generated Summary 僅在條件觸發時更新。";
  } else {
    bodyEl.textContent = messages.join(" ");
  }
}

function setBusy(isBusy) {
  const refreshBtn = document.getElementById("refreshBtn");
  refreshBtn.disabled = isBusy;
  refreshBtn.textContent = isBusy ? "更新中…" : "更新今天資料";
}

async function ensureBackfill(series) {
  // If there is already data, do nothing.
  if (series.length > 0) return series;

  setBusy(true);
  try {
    const points = await fetchBtcHistoryDaily180d();
    saveSeries(points);
    return points;
  } catch (e) {
    alert(`回填近半年歷史資料失敗：${e?.message ?? String(e)}`);
    return series;
  } finally {
    setBusy(false);
  }
}

async function refreshToday(series, { silent = false } = {}) {
  const dateKey = utcDayKey();
  setBusy(true);
  try {
    const btcPriceUsd = await fetchBtcPriceUsd();
    const navUsd = computeNavUsd(btcPriceUsd);
    const fetchedAt = new Date();

    const point = { date: dateKey, btcPriceUsd, navUsd };
    const next = upsertTodayPoint([...series], point);
    saveSeries(next);

    setKpi({ btcPriceUsd, fetchedAt, navUsd, dateKey });
    return next;
  } catch (e) {
    if (!silent) {
      alert(`更新失敗：${e?.message ?? String(e)}`);
    }
    return series;
  } finally {
    setBusy(false);
  }
}

async function init() {
  let series = loadSeries();

  const toggleShowBtc = document.getElementById("toggleShowBtc");
  const showBtc = Boolean(toggleShowBtc.checked);

  // First time use: backfill last ~180 days (daily) and draw immediately.
  series = await ensureBackfill(series);

  // Always ensure there is a point for today so BTC/NAV KPI is not empty.
  const today = utcDayKey();
  if (!series.some((p) => p.date === today)) {
    series = await refreshToday(series, { silent: true });
  }

  renderTable(series);
  renderChart(series, { showBtc });
  setSeriesMeta(series);
  updateAiSummary(series);

  // If there is a point for today, show it in KPIs without fetching immediately.
  const todayPoint = series.find((p) => p.date === today);
  if (todayPoint) {
    setKpi({
      btcPriceUsd: todayPoint.btcPriceUsd,
      fetchedAt: new Date(),
      navUsd: todayPoint.navUsd,
      dateKey: todayPoint.date,
    });
  }

  document.getElementById("refreshBtn").addEventListener("click", async () => {
    series = await refreshToday(series);
    renderTable(series);
    renderChart(series, { showBtc: Boolean(toggleShowBtc.checked) });
    setSeriesMeta(series);
     updateAiSummary(series);
  });

  document
    .getElementById("downloadCsvBtn")
    .addEventListener("click", () => {
      const csv = seriesToCsv(series);
      downloadText(`btc-nav-${utcDayKey()}.csv`, csv);
    });

  document.getElementById("clearBtn").addEventListener("click", () => {
    const ok = confirm("確定要清空所有歷史資料嗎？（僅影響本瀏覽器）");
    if (!ok) return;
    series = [];
    saveSeries(series);
    renderTable(series);
    renderChart(series, { showBtc: Boolean(toggleShowBtc.checked) });
    setSeriesMeta(series);
    document.getElementById("btcPrice").textContent = "—";
    document.getElementById("btcPriceMeta").textContent = "—";
    document.getElementById("navValue").textContent = "—";
    document.getElementById("navMeta").textContent = "—";
  });

  toggleShowBtc.addEventListener("change", () => {
    renderChart(series, { showBtc: Boolean(toggleShowBtc.checked) });
  });
}

window.addEventListener("DOMContentLoaded", init);

