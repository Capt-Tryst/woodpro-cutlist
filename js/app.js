import {
  parseDimension,
  formatDimension,
  convertUnit,
  calcBoardFeet,
} from './units.js';
import { optimizeSheetCuts, optimizeLinearCuts } from './packer.js';
import {
  verifyLicenseCode,
  getSavedLicense,
  saveLicense,
  clearLicense,
  checkUrlForLicense,
} from './license.js';

// Configure your Gumroad / LemonSqueezy checkout URL here before deploying
const CHECKOUT_URL = 'https://your-store.lemonsqueezy.com/checkout';

const FREE_MAX_SHEETS = 1;
const FREE_MAX_PARTS = 8;

const PALETTE = [
  '#fde68a', '#fed7aa', '#bfdbfe', '#bbf7d0', '#ddd6fe',
  '#fbcfe8', '#bae6fd', '#fecaca', '#d9f99d', '#e9d5ff',
];

const state = {
  unit: 'in', // 'in' | 'mm'
  kerfRaw: '1/8"',
  activeTab: 'sheet',
  isPro: false,
  proCode: null,
  stockSheets: [
    { id: 's1', label: '3/4" Birch Plywood', lengthRaw: '96"', widthRaw: '48"', qty: 1, cost: 72, isOffcut: false },
  ],
  parts: [
    { id: 'p1', label: 'Side Panels', lengthRaw: '48"', widthRaw: '12"', qty: 2, grain: 'length', edgeTop: false, edgeBottom: false, edgeLeft: true, edgeRight: false },
    { id: 'p2', label: 'Shelves', lengthRaw: '34 1/2"', widthRaw: '11 3/4"', qty: 3, grain: 'length', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
    { id: 'p3', label: 'Top & Bottom', lengthRaw: '36"', widthRaw: '12"', qty: 2, grain: 'length', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
    { id: 'p4', label: 'Toe Kick', lengthRaw: '34 1/2"', widthRaw: '4"', qty: 1, grain: 'none', edgeTop: false, edgeBottom: false, edgeLeft: false, edgeRight: false },
  ],
  stockBoards: [
    { id: 'b1', label: '2×4 Stud (8 ft)', lengthRaw: '96"', qty: 8, cost: 4.5, isOffcut: false },
  ],
  linearCuts: [
    { id: 'c1', label: 'Legs', lengthRaw: '34 1/2"', qty: 4 },
    { id: 'c2', label: 'Long Stretchers', lengthRaw: '68"', qty: 4 },
    { id: 'c3', label: 'Short Stretchers', lengthRaw: '27"', qty: 4 },
  ],
  bfRows: [
    { id: 'bf1', label: 'Hard Maple (4/4)', thicknessIn: 1.0, widthRaw: '6"', lengthRaw: '96"', qty: 4, pricePerBf: 7.5 },
    { id: 'bf2', label: 'Walnut Accent (8/4)', thicknessIn: 2.0, widthRaw: '5"', lengthRaw: '48"', qty: 2, pricePerBf: 14.0 },
  ],
  bfWastePct: 15,
  bfHardwareCost: 35,
};

// DOM refs
const $ = (id) => document.getElementById(id);

function uid(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initLicense() {
  const urlCode = checkUrlForLicense();
  const saved = getSavedLicense();
  if (urlCode || saved) {
    state.isPro = true;
    state.proCode = urlCode || saved.code;
  }
  const checkoutEl = $('checkoutLink');
  if (checkoutEl) checkoutEl.href = CHECKOUT_URL;
  updateProUI();
}

function updateProUI() {
  const btn = $('btnProStatus');
  const dlBtn = $('btnOfflineDownload');
  const unlockForm = $('proUnlockForm');
  const activeBox = $('proActiveBox');
  const codeDisplay = $('activeCodeDisplay');

  if (state.isPro) {
    btn.textContent = '✅ Pro Active';
    btn.classList.add('btn-pro');
    dlBtn.classList.remove('hidden');
    unlockForm.classList.add('hidden');
    activeBox.classList.remove('hidden');
    codeDisplay.textContent = state.proCode || 'ACTIVE';
  } else {
    btn.textContent = '🔓 Unlock Pro ($24)';
    dlBtn.classList.add('hidden');
    unlockForm.classList.remove('hidden');
    activeBox.classList.add('hidden');
  }
}

function renderAll() {
  const hintEl = $('partsHint');
  if (hintEl) {
    hintEl.innerHTML = state.unit === 'mm'
      ? 'Enter millimeters like <code>325</code> or <code>325.5</code>. Lock grain for visible faces.'
      : 'Enter fractions like <code>12 3/4</code> or decimals like <code>12.75</code>. Lock grain for visible faces.';
  }
  renderSheetInputs();
  renderLinearInputs();
  renderBfInputs();
  runSheetOptimization();
  runLinearOptimization();
  runBfCalculation();
}

/* ==================== 2D SHEET INPUTS & OUTPUTS ==================== */

function renderSheetInputs() {
  const sheetsEl = $('stockSheetsList');
  sheetsEl.innerHTML = '';
  state.stockSheets.forEach((s, idx) => {
    const row = document.createElement('div');
    row.className = 'row-card';
    row.innerHTML = `
      <div class="row-top">
        <input type="text" value="${escapeHtml(s.label)}" data-field="label" placeholder="Material name" />
        <label class="check-inline" title="Prioritize using this scrap/offcut first">
          <input type="checkbox" ${s.isOffcut ? 'checked' : ''} data-field="isOffcut" /> Scrap
        </label>
        <button type="button" class="btn-danger-ghost" title="Remove">&times;</button>
      </div>
      <div class="row-fields">
        <label>Length <input type="text" value="${escapeHtml(s.lengthRaw)}" data-field="lengthRaw" /></label>
        <label>Width <input type="text" value="${escapeHtml(s.widthRaw)}" data-field="widthRaw" /></label>
        <label>Qty <input type="number" min="1" value="${s.qty}" data-field="qty" /></label>
        <label>Cost ($) <input type="number" min="0" step="0.5" value="${(Number(s.cost) || 0).toFixed(2)}" data-field="cost" /></label>
      </div>
    `;
    row.querySelector('.btn-danger-ghost').addEventListener('click', () => {
      if (state.stockSheets.length > 1) {
        state.stockSheets.splice(idx, 1);
        renderSheetInputs();
        runSheetOptimization();
      }
    });
    row.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const f = e.target.dataset.field;
        if (f === 'isOffcut') s[f] = e.target.checked;
        else if (f === 'qty' || f === 'cost') s[f] = Number(e.target.value) || 0;
        else s[f] = e.target.value;
        runSheetOptimization();
      });
    });
    sheetsEl.appendChild(row);
  });

  const partsEl = $('partsList');
  partsEl.innerHTML = '';
  state.parts.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'row-card';
    row.innerHTML = `
      <div class="row-top">
        <input type="text" value="${escapeHtml(p.label)}" data-field="label" placeholder="Part name" />
        <button type="button" class="btn-danger-ghost" title="Remove">&times;</button>
      </div>
      <div class="row-fields">
        <label>Length <input type="text" value="${escapeHtml(p.lengthRaw)}" data-field="lengthRaw" /></label>
        <label>Width <input type="text" value="${escapeHtml(p.widthRaw)}" data-field="widthRaw" /></label>
        <label>Qty <input type="number" min="1" value="${p.qty}" data-field="qty" /></label>
        <label>Grain
          <select data-field="grain">
            <option value="none" ${p.grain === 'none' ? 'selected' : ''}>Free (Rotate)</option>
            <option value="length" ${p.grain === 'length' ? 'selected' : ''}>Lock Length</option>
            <option value="width" ${p.grain === 'width' ? 'selected' : ''}>Lock Width</option>
          </select>
        </label>
      </div>
      <div class="row-options">
        <div class="edge-pills" title="Mark edges needing edge-banding">
          <span>Edge Band:</span>
          <button type="button" class="edge-pill ${p.edgeTop ? 'active' : ''}" data-edge="edgeTop">Top</button>
          <button type="button" class="edge-pill ${p.edgeBottom ? 'active' : ''}" data-edge="edgeBottom">Bot</button>
          <button type="button" class="edge-pill ${p.edgeLeft ? 'active' : ''}" data-edge="edgeLeft">L</button>
          <button type="button" class="edge-pill ${p.edgeRight ? 'active' : ''}" data-edge="edgeRight">R</button>
        </div>
      </div>
    `;
    row.querySelector('.btn-danger-ghost').addEventListener('click', () => {
      state.parts.splice(idx, 1);
      renderSheetInputs();
      runSheetOptimization();
    });
    row.querySelectorAll('input, select').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const f = e.target.dataset.field;
        if (f === 'qty') p[f] = Math.max(1, parseInt(e.target.value, 10) || 1);
        else p[f] = e.target.value;
        runSheetOptimization();
      });
    });
    row.querySelectorAll('.edge-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const edge = btn.dataset.edge;
        p[edge] = !p[edge];
        btn.classList.toggle('active', p[edge]);
        runSheetOptimization();
      });
    });
    partsEl.appendChild(row);
  });
}

function runSheetOptimization() {
  const kerf = parseDimension(state.kerfRaw, state.unit);
  const safeKerf = Number.isFinite(kerf) ? kerf : (state.unit === 'mm' ? 3.2 : 0.125);

  const parsedSheets = state.stockSheets
    .map((s) => ({
      ...s,
      length: parseDimension(s.lengthRaw, state.unit),
      width: parseDimension(s.widthRaw, state.unit),
    }))
    .filter((s) => Number.isFinite(s.length) && Number.isFinite(s.width));

  const parsedParts = state.parts
    .map((p) => ({
      ...p,
      length: parseDimension(p.lengthRaw, state.unit),
      width: parseDimension(p.widthRaw, state.unit),
    }))
    .filter((p) => Number.isFinite(p.length) && Number.isFinite(p.width));

  // Enforce Free Tier limits gently if not Pro
  const totalRequestedSheets = parsedSheets.reduce((sum, s) => sum + (s.qty || 1), 0);
  const totalRequestedParts = parsedParts.reduce((sum, p) => sum + (p.qty || 1), 0);
  const hitsLimit = !state.isPro && (totalRequestedSheets > FREE_MAX_SHEETS || parsedParts.length > FREE_MAX_PARTS);
  $('freeTierBanner').classList.toggle('hidden', !hitsLimit);

  const effectiveSheets = state.isPro
    ? parsedSheets
    : parsedSheets.slice(0, 1).map((s) => ({ ...s, qty: 1 }));
  const effectiveParts = state.isPro ? parsedParts : parsedParts.slice(0, FREE_MAX_PARTS);

  const minOffcut = state.unit === 'mm' ? 150 : 6;
  const result = optimizeSheetCuts({
    parts: effectiveParts,
    stockSheets: effectiveSheets,
    kerf: safeKerf,
    minOffcutSize: minOffcut,
  });

  // Render KPI Summary
  const edgeLenFormatted =
    state.unit === 'mm'
      ? `${(result.summary.edgeBandingLength / 1000).toFixed(2)} m`
      : `${(result.summary.edgeBandingLength / 12).toFixed(1)} ft`;

  const displayTotalParts = state.isPro ? result.summary.totalParts : totalRequestedParts;
  $('sheetSummary').innerHTML = `
    <div class="kpi"><div class="kpi-label">Sheets Used</div><div class="kpi-val">${result.summary.sheetsUsed}</div></div>
    <div class="kpi"><div class="kpi-label">Parts Placed</div><div class="kpi-val">${result.summary.placedParts} / ${displayTotalParts}</div></div>
    <div class="kpi"><div class="kpi-label">Waste</div><div class="kpi-val">${result.summary.wastePct.toFixed(1)}%</div></div>
    <div class="kpi"><div class="kpi-label">Est. Wood Cost</div><div class="kpi-val">$${result.summary.totalCost.toFixed(2)}</div></div>
    <div class="kpi"><div class="kpi-label">Edge Banding</div><div class="kpi-val">${edgeLenFormatted}</div></div>
  `;

  // Unplaced alert (group identical unplaced parts)
  const unplacedEl = $('sheetUnplaced');
  if (result.unplaced.length > 0) {
    unplacedEl.classList.remove('hidden');
    const grouped = new Map();
    result.unplaced.forEach((u) => {
      const key = `${u.label} (${formatDimension(u.length, state.unit)} × ${formatDimension(u.width, state.unit)})`;
      grouped.set(key, (grouped.get(key) || 0) + 1);
    });
    const entries = Array.from(grouped.entries());
    const shown = entries.slice(0, 5).map(([k, count]) => (count > 1 ? `${count}× ${k}` : k)).join(', ');
    const moreCount = entries.length > 5 ? entries.slice(5).reduce((s, [, c]) => s + c, 0) : 0;
    const moreText = moreCount > 0 ? `, and ${moreCount} more` : '';
    unplacedEl.innerHTML = `<strong>${result.unplaced.length} part(s) did not fit</strong> on the available sheet(s): ${escapeHtml(shown + moreText)}${!state.isPro ? ' — <em>Free mode is limited to 1 sheet. Unlock Pro for unlimited sheets.</em>' : ''}`;
  } else {
    unplacedEl.classList.add('hidden');
  }

  // Render SVG Diagrams
  const diagEl = $('sheetDiagrams');
  diagEl.innerHTML = '';
  result.sheets.forEach((sheet) => {
    const card = document.createElement('div');
    card.className = 'sheet-card';
    const dimText = `${formatDimension(sheet.length, state.unit)} × ${formatDimension(sheet.width, state.unit)}`;
    const offcutsText = sheet.usableOffcuts.length
      ? `Usable offcuts: ${sheet.usableOffcuts.map((o) => `${formatDimension(o.w, state.unit)} × ${formatDimension(o.h, state.unit)}`).join(' · ')}`
      : 'No large offcuts remaining';

    card.innerHTML = `
      <div class="sheet-card-head">
        <h3>
          #${sheet.index}: ${escapeHtml(sheet.label)}
          <span class="sheet-badge ${sheet.isOffcut ? 'offcut' : ''}">${sheet.isOffcut ? 'Scrap Reused' : 'Full Sheet'}</span>
        </h3>
        <div class="sheet-meta">${dimText} · ${sheet.placed.length} part${sheet.placed.length === 1 ? '' : 's'} · ${sheet.wastePct.toFixed(1)}% waste</div>
      </div>
      <div class="svg-wrap">${buildSheetSvg(sheet)}</div>
      <div class="offcut-notes">${escapeHtml(offcutsText)}</div>
    `;
    diagEl.appendChild(card);
  });

  // Update print metadata
  $('printMeta').textContent = `Unit: ${state.unit === 'in' ? 'Inches' : 'Metric (mm)'} | Kerf: ${formatDimension(safeKerf, state.unit)} | Sheets: ${result.summary.sheetsUsed} | Est. Cost: $${result.summary.totalCost.toFixed(2)}`;
}

function buildSheetSvg(sheet) {
  const pad = 32;
  const viewW = 900;
  const scale = (viewW - pad * 2) / sheet.length;
  const viewH = sheet.width * scale + pad * 2;

  let rects = '';

  // Subtle wood-grain horizontal lines
  for (let y = pad + 18; y < viewH - pad; y += 22) {
    rects += `<line x1="${pad}" y1="${y}" x2="${viewW - pad}" y2="${y}" stroke="#e5dccb" stroke-width="1" stroke-dasharray="14 8" />`;
  }

  // Usable offcuts (dashed green)
  sheet.usableOffcuts.forEach((o) => {
    const x = pad + o.x * scale;
    const y = pad + o.y * scale;
    const w = o.w * scale;
    const h = o.h * scale;
    rects += `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f0fdf4" fill-opacity="0.55" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="5 4" />
      <text x="${x + w / 2}" y="${y + h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="#166534">
        Offcut ${formatDimension(o.w, state.unit)} × ${formatDimension(o.h, state.unit)}
      </text>
    `;
  });

  // Placed parts
  sheet.placed.forEach((p) => {
    const x = pad + p.x * scale;
    const y = pad + p.y * scale;
    const w = p.w * scale;
    const h = p.h * scale;
    const color = PALETTE[p.colorIndex % PALETTE.length];
    const dimLabel = `${formatDimension(p.w, state.unit)} × ${formatDimension(p.h, state.unit)}${p.rotated ? ' ↻' : ''}`;
    const showText = w > 48 && h > 26;

    rects += `
      <g>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" stroke="#231f1a" stroke-width="1.5" />
        ${showText ? `
          <text x="${x + w / 2}" y="${y + h / 2 - 7}" text-anchor="middle" dominant-baseline="middle" font-size="12" font-weight="700" fill="#1f1b16">${escapeHtml(p.label)}</text>
          <text x="${x + w / 2}" y="${y + h / 2 + 9}" text-anchor="middle" dominant-baseline="middle" font-size="10.5" fill="#443b30">${escapeHtml(dimLabel)}</text>
        ` : ''}
      </g>
    `;
  });

  return `
    <svg class="cut-svg" viewBox="0 0 ${viewW} ${viewH}" xmlns="http://www.w3.org/2000/svg">
      <rect x="${pad}" y="${pad}" width="${viewW - pad * 2}" height="${viewH - pad * 2}" fill="#f7f2e7" stroke="#78716c" stroke-width="2" />
      ${rects}
      <text x="${viewW / 2}" y="18" text-anchor="middle" font-size="13" font-weight="600" fill="#57534e">
        Length: ${formatDimension(sheet.length, state.unit)} (Grain Direction →)
      </text>
      <text x="16" y="${viewH / 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#57534e" transform="rotate(-90 16 ${viewH / 2})">
        Width: ${formatDimension(sheet.width, state.unit)}
      </text>
    </svg>
  `;
}

/* ==================== 1D LINEAR BOARDS ==================== */

function renderLinearInputs() {
  const boardsEl = $('stockBoardsList');
  boardsEl.innerHTML = '';
  state.stockBoards.forEach((b, idx) => {
    const row = document.createElement('div');
    row.className = 'row-card';
    row.innerHTML = `
      <div class="row-top">
        <input type="text" value="${escapeHtml(b.label)}" data-field="label" />
        <label class="check-inline"><input type="checkbox" ${b.isOffcut ? 'checked' : ''} data-field="isOffcut" /> Scrap</label>
        <button type="button" class="btn-danger-ghost">&times;</button>
      </div>
      <div class="row-fields row-fields-3">
        <label>Length <input type="text" value="${escapeHtml(b.lengthRaw)}" data-field="lengthRaw" /></label>
        <label>Qty <input type="number" min="1" value="${b.qty}" data-field="qty" /></label>
        <label>Cost ($) <input type="number" min="0" step="0.5" value="${(Number(b.cost) || 0).toFixed(2)}" data-field="cost" /></label>
      </div>
    `;
    row.querySelector('.btn-danger-ghost').addEventListener('click', () => {
      if (state.stockBoards.length > 1) {
        state.stockBoards.splice(idx, 1);
        renderLinearInputs();
        runLinearOptimization();
      }
    });
    row.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const f = e.target.dataset.field;
        if (f === 'isOffcut') b[f] = e.target.checked;
        else if (f === 'qty' || f === 'cost') b[f] = Number(e.target.value) || 0;
        else b[f] = e.target.value;
        runLinearOptimization();
      });
    });
    boardsEl.appendChild(row);
  });

  const cutsEl = $('linearCutsList');
  cutsEl.innerHTML = '';
  state.linearCuts.forEach((c, idx) => {
    const row = document.createElement('div');
    row.className = 'row-card';
    row.innerHTML = `
      <div class="row-top">
        <input type="text" value="${escapeHtml(c.label)}" data-field="label" />
        <button type="button" class="btn-danger-ghost">&times;</button>
      </div>
      <div class="row-fields row-fields-2">
        <label>Length <input type="text" value="${escapeHtml(c.lengthRaw)}" data-field="lengthRaw" /></label>
        <label>Qty <input type="number" min="1" value="${c.qty}" data-field="qty" /></label>
      </div>
    `;
    row.querySelector('.btn-danger-ghost').addEventListener('click', () => {
      state.linearCuts.splice(idx, 1);
      renderLinearInputs();
      runLinearOptimization();
    });
    row.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const f = e.target.dataset.field;
        c[f] = f === 'qty' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value;
        runLinearOptimization();
      });
    });
    cutsEl.appendChild(row);
  });
}

function runLinearOptimization() {
  const kerf = parseDimension(state.kerfRaw, state.unit);
  const safeKerf = Number.isFinite(kerf) ? kerf : (state.unit === 'mm' ? 3.2 : 0.125);

  const boards = state.stockBoards
    .map((b) => ({ ...b, length: parseDimension(b.lengthRaw, state.unit) }))
    .filter((b) => Number.isFinite(b.length));

  const cuts = state.linearCuts
    .map((c) => ({ ...c, length: parseDimension(c.lengthRaw, state.unit) }))
    .filter((c) => Number.isFinite(c.length));

  const result = optimizeLinearCuts({ cuts, stockBoards: boards, kerf: safeKerf });

  $('linearSummary').innerHTML = `
    <div class="kpi"><div class="kpi-label">Boards Used</div><div class="kpi-val">${result.summary.boardsUsed}</div></div>
    <div class="kpi"><div class="kpi-label">Cuts Placed</div><div class="kpi-val">${result.summary.placedCuts} / ${result.summary.totalCuts}</div></div>
    <div class="kpi"><div class="kpi-label">Waste</div><div class="kpi-val">${result.summary.wastePct.toFixed(1)}%</div></div>
    <div class="kpi"><div class="kpi-label">Est. Cost</div><div class="kpi-val">$${result.summary.totalCost.toFixed(2)}</div></div>
  `;

  const unplacedEl = $('linearUnplaced');
  if (result.unplaced.length > 0) {
    unplacedEl.classList.remove('hidden');
    unplacedEl.innerHTML = `<strong>${result.unplaced.length} cut(s) did not fit</strong> on available boards.`;
  } else {
    unplacedEl.classList.add('hidden');
  }

  const diagEl = $('linearDiagrams');
  diagEl.innerHTML = '';
  result.boards.forEach((b) => {
    const viewW = 900;
    const pad = 16;
    const scale = (viewW - pad * 2) / b.length;
    let segments = '';
    b.cuts.forEach((c) => {
      const x = pad + c.start * scale;
      const w = c.length * scale;
      const color = PALETTE[c.colorIndex % PALETTE.length];
      segments += `
        <rect x="${x}" y="12" width="${w}" height="46" fill="${color}" stroke="#231f1a" stroke-width="1.5" />
        ${w > 40 ? `<text x="${x + w / 2}" y="31" text-anchor="middle" font-size="12.5" font-weight="700" fill="#1f1b16">${escapeHtml(c.label)}</text>
        <text x="${x + w / 2}" y="47" text-anchor="middle" font-size="11" fill="#443b30">${escapeHtml(formatDimension(c.length, state.unit))}</text>` : ''}
      `;
    });
    const card = document.createElement('div');
    card.className = 'sheet-card';
    card.innerHTML = `
      <div class="sheet-card-head">
        <h3>#${b.index}: ${escapeHtml(b.label)}</h3>
        <div class="sheet-meta">Length: ${formatDimension(b.length, state.unit)} · Remaining: ${formatDimension(b.remaining, state.unit)}</div>
      </div>
      <svg class="cut-svg" viewBox="0 0 ${viewW} 70" xmlns="http://www.w3.org/2000/svg">
        <rect x="${pad}" y="12" width="${viewW - pad * 2}" height="46" fill="#f7f2e7" stroke="#78716c" stroke-width="1.5" />
        ${segments}
      </svg>
    `;
    diagEl.appendChild(card);
  });
}

/* ==================== BOARD-FOOT & COST ==================== */

function renderBfInputs() {
  const list = $('bfRows');
  list.innerHTML = '';
  state.bfRows.forEach((r, idx) => {
    const row = document.createElement('div');
    row.className = 'bf-row';
    row.innerHTML = `
      <label>Lumber Type <input type="text" value="${escapeHtml(r.label)}" data-field="label" placeholder="e.g. White Oak, Walnut" /></label>
      <label>Thickness
        <select data-field="thicknessIn">
          <option value="1" ${r.thicknessIn === 1 ? 'selected' : ''}>4/4 (1")</option>
          <option value="1.25" ${r.thicknessIn === 1.25 ? 'selected' : ''}>5/4 (1.25")</option>
          <option value="1.5" ${r.thicknessIn === 1.5 ? 'selected' : ''}>6/4 (1.5")</option>
          <option value="2" ${r.thicknessIn === 2 ? 'selected' : ''}>8/4 (2")</option>
        </select>
      </label>
      <label>Width <input type="text" value="${escapeHtml(r.widthRaw)}" data-field="widthRaw" /></label>
      <label>Length <input type="text" value="${escapeHtml(r.lengthRaw)}" data-field="lengthRaw" /></label>
      <label>Qty <input type="number" min="1" value="${r.qty}" data-field="qty" /></label>
      <label>$ / BF <input type="number" min="0" step="0.5" value="${(Number(r.pricePerBf) || 0).toFixed(2)}" data-field="pricePerBf" /></label>
      <button type="button" class="btn-danger-ghost no-print">&times;</button>
    `;
    row.querySelector('.btn-danger-ghost').addEventListener('click', () => {
      state.bfRows.splice(idx, 1);
      renderBfInputs();
      runBfCalculation();
    });
    row.querySelectorAll('input, select').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const f = e.target.dataset.field;
        if (f === 'thicknessIn' || f === 'qty' || f === 'pricePerBf') r[f] = Number(e.target.value) || 0;
        else r[f] = e.target.value;
        runBfCalculation();
      });
    });
    list.appendChild(row);
  });
}

function runBfCalculation() {
  let netBf = 0;
  let lumberCost = 0;
  state.bfRows.forEach((r) => {
    const w = parseDimension(r.widthRaw, 'in');
    const l = parseDimension(r.lengthRaw, 'in');
    const bf = calcBoardFeet(r.thicknessIn, w, l, 'in') * (r.qty || 1);
    netBf += bf;
    lumberCost += bf * (r.pricePerBf || 0);
  });
  const wasteMult = 1 + (Number(state.bfWastePct) || 0) / 100;
  const grossBf = netBf * wasteMult;
  const grossLumberCost = lumberCost * wasteMult;
  const totalProject = grossLumberCost + (Number(state.bfHardwareCost) || 0);

  $('bfSummary').innerHTML = `
    <div class="kpi"><div class="kpi-label">Net Board Feet</div><div class="kpi-val">${netBf.toFixed(2)} BF</div></div>
    <div class="kpi"><div class="kpi-label">Order Total (w/ ${state.bfWastePct}% Waste)</div><div class="kpi-val">${grossBf.toFixed(2)} BF</div></div>
    <div class="kpi"><div class="kpi-label">Lumber Cost</div><div class="kpi-val">$${grossLumberCost.toFixed(2)}</div></div>
    <div class="kpi"><div class="kpi-label">Total Project Est.</div><div class="kpi-val">$${totalProject.toFixed(2)}</div></div>
  `;
}

/* ==================== PRESETS & EVENTS ==================== */

function applyPreset(name) {
  if (!name) return;
  if (name === 'bookshelf') {
    state.activeTab = 'sheet';
    state.stockSheets = [
      { id: uid('s'), label: '3/4" Birch Plywood', lengthRaw: '96"', widthRaw: '48"', qty: 1, cost: 72, isOffcut: false },
    ];
    state.parts = [
      { id: uid('p'), label: 'Side Panels', lengthRaw: '48"', widthRaw: '12"', qty: 2, grain: 'length', edgeTop: false, edgeBottom: false, edgeLeft: true, edgeRight: false },
      { id: uid('p'), label: 'Shelves', lengthRaw: '34 1/2"', widthRaw: '11 3/4"', qty: 3, grain: 'length', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
      { id: uid('p'), label: 'Top & Bottom', lengthRaw: '36"', widthRaw: '12"', qty: 2, grain: 'length', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
      { id: uid('p'), label: 'Toe Kick', lengthRaw: '34 1/2"', widthRaw: '4"', qty: 1, grain: 'none', edgeTop: false, edgeBottom: false, edgeLeft: false, edgeRight: false },
    ];
  } else if (name === 'cabinet') {
    state.activeTab = 'sheet';
    state.stockSheets = [
      { id: uid('s'), label: 'Shop Offcut 3/4"', lengthRaw: '48"', widthRaw: '32"', qty: 1, cost: 0, isOffcut: true },
      { id: uid('s'), label: '3/4" Maple Ply', lengthRaw: '96"', widthRaw: '48"', qty: 2, cost: 85, isOffcut: false },
    ];
    state.parts = [
      { id: uid('p'), label: 'Cabinet Sides', lengthRaw: '34 1/2"', widthRaw: '24"', qty: 2, grain: 'length', edgeTop: false, edgeBottom: false, edgeLeft: true, edgeRight: false },
      { id: uid('p'), label: 'Bottom Deck', lengthRaw: '28 1/2"', widthRaw: '23 1/4"', qty: 1, grain: 'none', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
      { id: uid('p'), label: 'Adj. Shelf', lengthRaw: '28 1/4"', widthRaw: '22"', qty: 1, grain: 'length', edgeTop: true, edgeBottom: false, edgeLeft: false, edgeRight: false },
      { id: uid('p'), label: 'Door Panels', lengthRaw: '29 3/4"', widthRaw: '14 7/8"', qty: 2, grain: 'length', edgeTop: true, edgeBottom: true, edgeLeft: true, edgeRight: true },
    ];
  } else if (name === 'workbench') {
    state.activeTab = 'linear';
    state.stockBoards = [
      { id: uid('b'), label: '2×4×8\' SPF', lengthRaw: '96"', qty: 10, cost: 4.5, isOffcut: false },
    ];
    state.linearCuts = [
      { id: uid('c'), label: 'Legs', lengthRaw: '34 1/2"', qty: 4 },
      { id: uid('c'), label: 'Long Rails', lengthRaw: '68"', qty: 4 },
      { id: uid('c'), label: 'Cross Braces', lengthRaw: '27"', qty: 6 },
    ];
  }
  switchTab(state.activeTab);
  renderAll();
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

/**
 * Download a self-contained offline HTML copy of WoodPro (for Pro users).
 */
async function downloadOfflineEdition() {
  try {
    // If already running as a standalone file without module script, serialize document directly
    const isStandalone = !document.querySelector('script[type="module"][src="js/app.js"]');
    let htmlOut = '';
    if (isStandalone) {
      htmlOut = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
    } else {
      const [htmlText, cssText, unitsText, packerText, licenseText, appText] = await Promise.all([
        fetch('index.html').then((r) => r.text()),
        fetch('styles.css').then((r) => r.text()),
        fetch('js/units.js').then((r) => r.text()),
        fetch('js/packer.js').then((r) => r.text()),
        fetch('js/license.js').then((r) => r.text()),
        fetch('js/app.js').then((r) => r.text()),
      ]);

      const stripModuleSyntax = (src) =>
        src
          .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
          .replace(/^export\s+/gm, '');

      const combinedJs = [unitsText, packerText, licenseText, appText]
        .map(stripModuleSyntax)
        .join('\n\n');

      htmlOut = htmlText
        .replace('<link rel="stylesheet" href="styles.css" />', `<style>\n${cssText}\n</style>`)
        .replace('<script type="module" src="js/app.js"></script>', `<script>\n(() => {\n${combinedJs}\n})();\n</script>`);
    }

    const blob = new Blob([htmlOut], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'WoodPro-CutList-Offline.html';
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (err) {
    alert('Could not package offline file from local disk. Host over HTTP or run build_offline.py.');
  }
}

function bindEvents() {
  // Unit toggle
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextUnit = btn.dataset.unit;
      if (nextUnit === state.unit) return;
      const oldUnit = state.unit;
      state.unit = nextUnit;

      // Convert kerf & displayed dimensions cleanly
      const k = parseDimension(state.kerfRaw, oldUnit);
      if (Number.isFinite(k)) {
        const converted = convertUnit(k, oldUnit, nextUnit);
        state.kerfRaw = nextUnit === 'mm' ? `${converted.toFixed(1)}` : formatDimension(converted, 'in', 32);
        $('kerfInput').value = state.kerfRaw;
      }

      const convRaw = (raw) => {
        const val = parseDimension(raw, oldUnit);
        if (!Number.isFinite(val)) return raw;
        const c = convertUnit(val, oldUnit, nextUnit);
        return nextUnit === 'mm' ? `${Math.round(c)}` : formatDimension(c, 'in', 16);
      };

      state.stockSheets.forEach((s) => { s.lengthRaw = convRaw(s.lengthRaw); s.widthRaw = convRaw(s.widthRaw); });
      state.parts.forEach((p) => { p.lengthRaw = convRaw(p.lengthRaw); p.widthRaw = convRaw(p.widthRaw); });
      state.stockBoards.forEach((b) => { b.lengthRaw = convRaw(b.lengthRaw); });
      state.linearCuts.forEach((c) => { c.lengthRaw = convRaw(c.lengthRaw); });

      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.unit === nextUnit));
      renderAll();
    });
  });

  $('kerfInput').addEventListener('change', (e) => {
    state.kerfRaw = e.target.value;
    runSheetOptimization();
    runLinearOptimization();
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('presetSelect').addEventListener('change', (e) => {
    applyPreset(e.target.value);
    e.target.value = '';
  });

  $('btnAddSheet').addEventListener('click', () => {
    state.stockSheets.push({
      id: uid('s'),
      label: 'Plywood Sheet',
      lengthRaw: state.unit === 'mm' ? '2440' : '96"',
      widthRaw: state.unit === 'mm' ? '1220' : '48"',
      qty: 1,
      cost: 70,
      isOffcut: false,
    });
    renderSheetInputs();
    runSheetOptimization();
  });

  $('btnAddPart').addEventListener('click', () => {
    state.parts.push({
      id: uid('p'),
      label: `Part ${state.parts.length + 1}`,
      lengthRaw: state.unit === 'mm' ? '600' : '24"',
      widthRaw: state.unit === 'mm' ? '300' : '12"',
      qty: 1,
      grain: 'none',
      edgeTop: false,
      edgeBottom: false,
      edgeLeft: false,
      edgeRight: false,
    });
    renderSheetInputs();
    runSheetOptimization();
  });

  $('btnAddBoard').addEventListener('click', () => {
    state.stockBoards.push({
      id: uid('b'),
      label: '2×4×8\'',
      lengthRaw: state.unit === 'mm' ? '2440' : '96"',
      qty: 4,
      cost: 4.5,
      isOffcut: false,
    });
    renderLinearInputs();
    runLinearOptimization();
  });

  $('btnAddLinearCut').addEventListener('click', () => {
    state.linearCuts.push({
      id: uid('c'),
      label: `Cut ${state.linearCuts.length + 1}`,
      lengthRaw: state.unit === 'mm' ? '900' : '36"',
      qty: 2,
    });
    renderLinearInputs();
    runLinearOptimization();
  });

  $('btnAddBfRow').addEventListener('click', () => {
    state.bfRows.push({
      id: uid('bf'),
      label: 'White Oak (4/4)',
      thicknessIn: 1.0,
      widthRaw: '6"',
      lengthRaw: '96"',
      qty: 2,
      pricePerBf: 8.5,
    });
    renderBfInputs();
    runBfCalculation();
  });

  $('bfWastePct').addEventListener('change', (e) => {
    state.bfWastePct = Number(e.target.value) || 0;
    runBfCalculation();
  });
  $('bfHardwareCost').addEventListener('change', (e) => {
    state.bfHardwareCost = Number(e.target.value) || 0;
    runBfCalculation();
  });

  // Print
  $('btnPrint').addEventListener('click', () => {
    if (!state.isPro) {
      $('proModal').classList.remove('hidden');
      return;
    }
    window.print();
  });

  // Pro Modal
  const openModal = () => $('proModal').classList.remove('hidden');
  $('btnProStatus').addEventListener('click', openModal);
  $('btnBannerUnlock').addEventListener('click', openModal);
  $('btnCloseModal').addEventListener('click', () => $('proModal').classList.add('hidden'));
  $('proModal').addEventListener('click', (e) => {
    if (e.target === $('proModal')) $('proModal').classList.add('hidden');
  });

  $('btnActivateKey').addEventListener('click', () => {
    const val = $('licenseKeyInput').value;
    const errEl = $('licenseError');
    if (verifyLicenseCode(val)) {
      saveLicense(val);
      state.isPro = true;
      state.proCode = val.trim().toUpperCase();
      errEl.classList.add('hidden');
      updateProUI();
      renderAll();
    } else {
      errEl.textContent = 'Invalid code. Check the WOOD-XXXX-XXXX-XXXX code from your purchase email.';
      errEl.classList.remove('hidden');
    }
  });

  $('btnDeactivateKey').addEventListener('click', () => {
    clearLicense();
    state.isPro = false;
    state.proCode = null;
    updateProUI();
    renderAll();
  });

  $('btnOfflineDownload').addEventListener('click', downloadOfflineEdition);
  $('btnModalDownloadOffline').addEventListener('click', downloadOfflineEdition);
}

// Boot
initLicense();
bindEvents();
renderAll();
