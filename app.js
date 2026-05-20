const DELAY_LIMIT = 30;
const DEFAULT_FILE = "complaints.csv";

let monthlyChart;

const el = {
  dataStatus: document.getElementById("dataStatus"),
  dropZone: document.getElementById("dropZone"),
  fileInput: document.getElementById("fileInput"),
  totalComplaints: document.getElementById("totalComplaints"),
  totalMom: document.getElementById("totalMom"),
  delayRate: document.getElementById("delayRate"),
  delayRisk: document.getElementById("delayRisk"),
  avgDays: document.getElementById("avgDays"),
  avgDaysMom: document.getElementById("avgDaysMom"),
  avgSatisfaction: document.getElementById("avgSatisfaction"),
  satisfactionNote: document.getElementById("satisfactionNote"),
  insightList: document.getElementById("insightList"),
  heatmap: document.getElementById("heatmap"),
  regionBars: document.getElementById("regionBars"),
};

const fmt = new Intl.NumberFormat("ko-KR");

document.addEventListener("DOMContentLoaded", () => {
  if (window.lucide) lucide.createIcons();
  bindUpload();
  loadDefaultCsv();
});

function bindUpload() {
  ["dragenter", "dragover"].forEach((eventName) => {
    el.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      el.dropZone.classList.add("is-dragover");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    el.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      el.dropZone.classList.remove("is-dragover");
    });
  });

  el.dropZone.addEventListener("drop", (event) => {
    const file = event.dataTransfer.files[0];
    if (file) parseUploadedFile(file);
  });

  el.fileInput.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (file) parseUploadedFile(file);
  });
}

async function loadDefaultCsv() {
  try {
    const response = await fetch(DEFAULT_FILE);
    if (!response.ok) throw new Error("CSV 로드 실패");
    const csvText = await response.text();
    parseCsv(csvText, DEFAULT_FILE);
  } catch (error) {
    el.dataStatus.textContent = "CSV를 업로드해 주세요";
    showEmptyState("기본 complaints.csv를 불러오지 못했습니다. CSV 파일을 업로드해 주세요.");
  }
}

function parseUploadedFile(file) {
  if (!file.name.toLowerCase().endsWith(".csv")) {
    el.dataStatus.textContent = "CSV 파일만 업로드 가능";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => parseCsv(reader.result, file.name);
  reader.readAsText(file, "UTF-8");
}

function parseCsv(csvText, fileName) {
  Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim(),
    complete: ({ data }) => {
      const records = normalizeRows(data);
      if (!records.length) {
        showEmptyState("분석할 수 있는 행이 없습니다.");
        return;
      }
      el.dataStatus.textContent = `${fileName} · ${fmt.format(records.length)}건 분석`;
      renderDashboard(records);
    },
    error: () => showEmptyState("CSV 파싱 중 오류가 발생했습니다."),
  });
}

function normalizeRows(rows) {
  return rows
    .map((row) => {
      const date = parseDate(row["접수일"]);
      const days = toNumber(row["처리기간_일수"]);
      const satisfaction = toNumber(row["만족도"] ?? row["만족도점수"]);
      return {
        date,
        month: date ? toMonthKey(date) : "",
        status: clean(row["처리상태"]) || "미분류",
        type: clean(row["민원유형"]) || "미분류",
        region: clean(row["지역"]) || "기타",
        industry: clean(row["산업분야"]) || "미분류",
        days,
        satisfaction,
        delayed: Number.isFinite(days) && days > DELAY_LIMIT,
      };
    })
    .filter((row) => row.date && row.month);
}

function renderDashboard(records) {
  const months = [...new Set(records.map((row) => row.month))].sort();
  const currentMonth = months.at(-1);
  const previousMonth = getPreviousMonth(currentMonth);
  const currentRows = records.filter((row) => row.month === currentMonth);
  const previousRows = records.filter((row) => row.month === previousMonth);

  renderKpis(records, currentRows, previousRows);
  renderMonthlyChart(records, months);
  renderHeatmap(records);
  renderRegionBars(records);
  renderInsights(records, currentRows, previousRows, currentMonth);
}

function renderKpis(records, currentRows, previousRows) {
  const totalMom = percentChange(currentRows.length, previousRows.length);
  const delayed = records.filter((row) => row.delayed).length;
  const delayRate = records.length ? (delayed / records.length) * 100 : 0;
  const avgDays = average(records.map((row) => row.days));
  const avgCurrentDays = average(currentRows.map((row) => row.days));
  const avgPrevDays = average(previousRows.map((row) => row.days));
  const avgSatisfaction = average(records.map((row) => row.satisfaction));

  el.totalComplaints.textContent = `${fmt.format(currentRows.length)}건`;
  setTrend(el.totalMom, totalMom, "민원");

  el.delayRate.textContent = `${delayRate.toFixed(1)}%`;
  el.delayRisk.textContent = `${fmt.format(delayed)}건 지연 · ${delayLabel(delayRate)}`;
  el.delayRisk.className = delayRiskClass(delayRate);

  el.avgDays.textContent = `${avgDays.toFixed(1)}일`;
  setTrend(el.avgDaysMom, percentChange(avgCurrentDays, avgPrevDays), "처리기간", true);

  el.avgSatisfaction.textContent = Number.isFinite(avgSatisfaction) ? `${avgSatisfaction.toFixed(1)}점` : "N/A";
  el.satisfactionNote.textContent = avgSatisfaction < 3.5 ? "개선 필요" : "양호";
  el.satisfactionNote.className = avgSatisfaction < 3.5 ? "risk-watch" : "risk-normal";
}

function renderMonthlyChart(records, months) {
  const monthlyCounts = months.map((month) => records.filter((row) => row.month === month).length);
  const delayedCounts = months.map((month) => records.filter((row) => row.month === month && row.delayed).length);
  const labels = months.map((month) => month.replace("-", "."));

  if (monthlyChart) monthlyChart.destroy();
  monthlyChart = new Chart(document.getElementById("monthlyChart"), {
    data: {
      labels,
      datasets: [
        {
          type: "bar",
          label: "지연 건수",
          data: delayedCounts,
          backgroundColor: "rgba(225, 29, 72, 0.78)",
          borderRadius: 6,
          yAxisID: "y",
        },
        {
          type: "line",
          label: "접수 건수",
          data: monthlyCounts,
          borderColor: "#003478",
          backgroundColor: "#003478",
          borderWidth: 3,
          tension: 0.32,
          pointRadius: 4,
          yAxisID: "y",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { usePointStyle: true, boxWidth: 8, font: { weight: "700" } } },
        tooltip: { mode: "index", intersect: false },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: "#67738a", font: { weight: "700" } } },
        y: { beginAtZero: true, ticks: { precision: 0, color: "#67738a" }, grid: { color: "#edf2f8" } },
      },
    },
  });
}

function renderHeatmap(records) {
  const industries = topKeys(records, "industry", 7);
  const types = topKeys(records, "type", 6);
  const matrix = industries.map((industry) =>
    types.map((type) => records.filter((row) => row.industry === industry && row.type === type).length),
  );
  const max = Math.max(1, ...matrix.flat());

  const grid = document.createElement("div");
  grid.className = "heatmap-grid";
  grid.style.gridTemplateColumns = `120px repeat(${types.length}, minmax(86px, 1fr))`;
  grid.appendChild(cell("", "heatmap-head"));
  types.forEach((type) => grid.appendChild(cell(type, "heatmap-head")));

  industries.forEach((industry, rowIndex) => {
    grid.appendChild(cell(industry, "heatmap-row-label"));
    types.forEach((type, colIndex) => {
      const count = matrix[rowIndex][colIndex];
      const intensity = count / max;
      const bg = `rgba(0, 52, 120, ${0.08 + intensity * 0.72})`;
      const node = cell(count ? `${count}건` : "-", "heatmap-cell");
      node.style.background = bg;
      node.style.color = intensity > 0.55 ? "#fff" : "#0f2448";
      node.title = `${industry} · ${type}: ${count}건`;
      grid.appendChild(node);
    });
  });

  el.heatmap.replaceChildren(grid);
}

function renderRegionBars(records) {
  const counts = countBy(records, "region");
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 9);
  const max = Math.max(1, ...entries.map(([, count]) => count));

  el.regionBars.replaceChildren(
    ...entries.map(([region, count]) => {
      const row = document.createElement("div");
      row.className = "region-row";
      row.innerHTML = `
        <span>${region}</span>
        <div class="region-track"><div class="region-fill" style="width: ${(count / max) * 100}%"></div></div>
        <span>${fmt.format(count)}</span>
      `;
      return row;
    }),
  );
}

function renderInsights(records, currentRows, previousRows, currentMonth) {
  const insights = [];
  const delayRate = records.length ? (records.filter((row) => row.delayed).length / records.length) * 100 : 0;
  const industrySurge = findLargestSurge(currentRows, previousRows, "industry");
  const typeSurge = findLargestSurge(currentRows, previousRows, "type");
  const lowSatisfactionType = findLowestSatisfactionType(records);
  const worstCombo = findWorstCombo(records);

  if (industrySurge && typeSurge) {
    insights.push({
      tone: industrySurge.rate >= 20 ? "risk" : "watch",
      icon: "trending-up",
      text: `이번 달 <b>${industrySurge.key}</b> 산업 민원은 전월 대비 <b>${formatPercent(industrySurge.rate)}</b> 변동했고, <b>${typeSurge.key}</b> 유형이 가장 크게 움직였습니다.`,
    });
  }

  insights.push({
    tone: delayRate >= 15 ? "risk" : delayRate >= 8 ? "watch" : "good",
    icon: "alarm-clock",
    text: `전체 민원의 <b>${delayRate.toFixed(1)}%</b>가 법정 처리 기한 ${DELAY_LIMIT}일을 초과했습니다. ${delayRate >= 15 ? "지연 건 집중 점검이 필요합니다." : "현재 수준을 모니터링하세요."}`,
  });

  if (lowSatisfactionType) {
    insights.push({
      tone: lowSatisfactionType.avg < 3.5 ? "watch" : "good",
      icon: "message-square-warning",
      text: `만족도가 가장 낮은 유형은 <b>${lowSatisfactionType.key}</b>이며 평균 <b>${lowSatisfactionType.avg.toFixed(1)}점</b>입니다.`,
    });
  }

  if (worstCombo) {
    insights.push({
      tone: "risk",
      icon: "scan-search",
      text: `산업 x 유형 집중도는 <b>${worstCombo.industry}</b> 산업의 <b>${worstCombo.type}</b> 민원이 <b>${worstCombo.count}건</b>으로 가장 높습니다.`,
    });
  }

  insights.push({
    tone: "good",
    icon: "calendar-check",
    text: `현재 기준 월은 <b>${currentMonth.replace("-", ".")}</b>이며, 업로드 데이터의 최신 접수월을 자동으로 기준 삼았습니다.`,
  });

  el.insightList.replaceChildren(
    ...insights.map((item) => {
      const li = document.createElement("li");
      li.className = item.tone;
      li.innerHTML = `<span class="insight-mark"><i data-lucide="${item.icon}"></i></span><span>${item.text}</span>`;
      return li;
    }),
  );
  if (window.lucide) lucide.createIcons();
}

function findLargestSurge(currentRows, previousRows, key) {
  const current = countBy(currentRows, key);
  const previous = countBy(previousRows, key);
  return Object.keys({ ...current, ...previous })
    .map((name) => ({ key: name, rate: percentChange(current[name] || 0, previous[name] || 0), count: current[name] || 0 }))
    .filter((item) => item.count > 0 && Number.isFinite(item.rate))
    .sort((a, b) => b.rate - a.rate)[0];
}

function findLowestSatisfactionType(records) {
  return Object.entries(groupBy(records.filter((row) => Number.isFinite(row.satisfaction)), "type"))
    .map(([key, rows]) => ({ key, avg: average(rows.map((row) => row.satisfaction)) }))
    .filter((item) => Number.isFinite(item.avg))
    .sort((a, b) => a.avg - b.avg)[0];
}

function findWorstCombo(records) {
  const counts = {};
  records.forEach((row) => {
    const key = `${row.industry}|||${row.type}`;
    counts[key] = (counts[key] || 0) + 1;
  });
  const [key, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
  if (!key) return null;
  const [industry, type] = key.split("|||");
  return { industry, type, count };
}

function showEmptyState(message) {
  el.insightList.innerHTML = `<li class="watch"><span class="insight-mark"><i data-lucide="file-warning"></i></span><span>${message}</span></li>`;
  if (window.lucide) lucide.createIcons();
}

function setTrend(node, value, label, inverseGood = false) {
  if (!Number.isFinite(value)) {
    node.textContent = "전월 데이터 없음";
    node.className = "flat";
    return;
  }
  const direction = value > 0 ? "▲" : value < 0 ? "▼" : "→";
  node.textContent = `${direction} 전월 대비 ${Math.abs(value).toFixed(1)}%`;
  const isGood = inverseGood ? value <= 0 : value < 0;
  node.className = value === 0 ? "flat" : isGood ? "down" : "up";
  node.title = `${label} 전월 대비 ${value.toFixed(1)}%`;
}

function delayLabel(rate) {
  if (rate >= 15) return "위험";
  if (rate >= 8) return "주의";
  return "정상";
}

function delayRiskClass(rate) {
  if (rate >= 15) return "risk-danger";
  if (rate >= 8) return "risk-watch";
  return "risk-normal";
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(String(value).trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

function toMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getPreviousMonth(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 2, 1);
  return toMonthKey(date);
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return NaN;
  const num = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(num) ? num : NaN;
}

function clean(value) {
  return String(value ?? "").trim();
}

function average(values) {
  const nums = values.filter(Number.isFinite);
  return nums.length ? nums.reduce((sum, value) => sum + value, 0) / nums.length : NaN;
}

function percentChange(current, previous) {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return NaN;
  return ((current - previous) / previous) * 100;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "신규 발생";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function countBy(rows, key) {
  return rows.reduce((acc, row) => {
    acc[row[key]] = (acc[row[key]] || 0) + 1;
    return acc;
  }, {});
}

function groupBy(rows, key) {
  return rows.reduce((acc, row) => {
    acc[row[key]] = acc[row[key]] || [];
    acc[row[key]].push(row);
    return acc;
  }, {});
}

function topKeys(rows, key, limit) {
  return Object.entries(countBy(rows, key))
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}

function cell(text, className) {
  const node = document.createElement("div");
  node.className = `heatmap-cell ${className}`;
  node.textContent = text;
  return node;
}
