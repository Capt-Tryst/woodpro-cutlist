/**
 * 2D Guillotine Sheet Optimizer & 1D Linear Board Optimizer.
 *
 * Designed for real woodworking:
 *  - All cuts are straight edge-to-edge guillotine cuts (table saw / track saw compatible).
 *  - Kerf width is deducted on internal cuts (parts + kerf fit inside stock, clamped cleanly at edges).
 *  - Grain direction can be locked ('length' or 'width') or free ('none' = allow 90 deg rotation).
 *  - Offcuts/scrap sheets are prioritized before pulling full sheets.
 */

const EPS = 1e-6;

/**
 * Expand part rows with qty > 1 into individual part instances.
 */
function expandParts(parts) {
  const expanded = [];
  parts.forEach((p, idx) => {
    const qty = Math.max(1, Math.floor(Number(p.qty) || 1));
    for (let i = 0; i < qty; i++) {
      expanded.push({
        id: `${p.id || idx}_${i + 1}`,
        sourceId: p.id || `part_${idx}`,
        label: p.label || `Part ${idx + 1}`,
        length: Number(p.length),
        width: Number(p.width),
        grain: p.grain || 'none', // 'none' | 'length' (along stock length)
        edgeTop: Boolean(p.edgeTop),
        edgeBottom: Boolean(p.edgeBottom),
        edgeLeft: Boolean(p.edgeLeft),
        edgeRight: Boolean(p.edgeRight),
        colorIndex: idx,
      });
    }
  });
  return expanded;
}

/**
 * Determine valid orientations for a part on a stock sheet.
 * Stock coordinate system: X = length (horizontal), Y = width (vertical).
 * Grain on stock runs along X (length).
 */
function getOrientations(part) {
  const normal = { w: part.length, h: part.width, rotated: false };
  const rotated = { w: part.width, h: part.length, rotated: true };

  if (part.grain === 'length') {
    // Part length must align with stock length (X axis)
    return [normal];
  }
  if (part.grain === 'width') {
    // Part width must align with stock length (X axis)
    return [rotated];
  }
  // Free grain: try both if non-square
  if (Math.abs(part.length - part.width) < EPS) {
    return [normal];
  }
  return [normal, rotated];
}

/**
 * Try packing remaining parts into a single sheet using Guillotine Best-Area-Fit
 * with configurable split rule ('shorter_leftover' | 'longer_leftover' | 'horizontal' | 'vertical').
 */
function packSingleSheet(sheetSpec, parts, kerf, splitRule) {
  const stockW = sheetSpec.length;
  const stockH = sheetSpec.width;
  const freeRects = [{ x: 0, y: 0, w: stockW, h: stockH }];
  const placed = [];
  const unplaced = [];

  for (const part of parts) {
    const orientations = getOrientations(part);
    let bestChoice = null;

    for (let rIdx = 0; rIdx < freeRects.length; rIdx++) {
      const rect = freeRects[rIdx];
      for (const ori of orientations) {
        if (ori.w <= rect.w + EPS && ori.h <= rect.h + EPS) {
          // Best Short Side Fit + Area Fit score (lower is better)
          const leftoverW = rect.w - ori.w;
          const leftoverH = rect.h - ori.h;
          const areaFit = rect.w * rect.h - ori.w * ori.h;
          const shortSide = Math.min(leftoverW, leftoverH);
          const score = areaFit * 1000 + shortSide;

          if (!bestChoice || score < bestChoice.score) {
            bestChoice = { rIdx, rect, ori, score };
          }
        }
      }
    }

    if (!bestChoice) {
      unplaced.push(part);
      continue;
    }

    const { rIdx, rect, ori } = bestChoice;
    placed.push({
      ...part,
      x: rect.x,
      y: rect.y,
      w: ori.w,
      h: ori.h,
      rotated: ori.rotated,
    });

    // Remove used freeRect and split remaining L-shape with guillotine cut + kerf
    freeRects.splice(rIdx, 1);

    const remRightW = rect.w - ori.w - kerf;
    const remBottomH = rect.h - ori.h - kerf;

    let splitHorizontal;
    if (splitRule === 'horizontal') {
      splitHorizontal = true;
    } else if (splitRule === 'vertical') {
      splitHorizontal = false;
    } else if (splitRule === 'shorter_leftover') {
      splitHorizontal = remRightW <= remBottomH;
    } else {
      // longer_leftover (SAS / LAS)
      splitHorizontal = remRightW >= remBottomH;
    }

    if (splitHorizontal) {
      // Top-right strip: height = ori.h
      if (remRightW > EPS) {
        freeRects.push({
          x: rect.x + ori.w + kerf,
          y: rect.y,
          w: remRightW,
          h: ori.h,
        });
      }
      // Full-width bottom strip
      if (remBottomH > EPS) {
        freeRects.push({
          x: rect.x,
          y: rect.y + ori.h + kerf,
          w: rect.w,
          h: remBottomH,
        });
      }
    } else {
      // Full-height right strip
      if (remRightW > EPS) {
        freeRects.push({
          x: rect.x + ori.w + kerf,
          y: rect.y,
          w: remRightW,
          h: rect.h,
        });
      }
      // Bottom-left strip: width = ori.w
      if (remBottomH > EPS) {
        freeRects.push({
          x: rect.x,
          y: rect.y + ori.h + kerf,
          w: ori.w,
          h: remBottomH,
        });
      }
    }
  }

  return { placed, unplaced, freeRects };
}

/**
 * Run 2D optimization across available offcuts + stock sheets.
 * Tries multiple sorting + split heuristics and picks the layout that:
 *   1. Places the most parts (ideally all)
 *   2. Uses the fewest total sheets (prioritizing scrap/offcuts)
 *   3. Minimizes total waste area
 */
export function optimizeSheetCuts({
  parts = [],
  stockSheets = [], // [{ id, label, length, width, qty, cost, isOffcut }]
  kerf = 0.125,
  minOffcutSize = 6,
}) {
  const expanded = expandParts(parts);
  if (expanded.length === 0 || stockSheets.length === 0) {
    return {
      sheets: [],
      unplaced: expanded,
      summary: {
        totalParts: expanded.length,
        placedParts: 0,
        sheetsUsed: 0,
        offcutsUsed: 0,
        totalStockArea: 0,
        totalPartArea: 0,
        wastePct: 0,
        totalCost: 0,
        edgeBandingLength: 0,
      },
    };
  }

  // Build ordered pool of stock sheets: offcuts first, then regular sheets
  const buildStockPool = () => {
    const pool = [];
    const offcuts = stockSheets.filter((s) => s.isOffcut);
    const regulars = stockSheets.filter((s) => !s.isOffcut);

    offcuts.forEach((s) => {
      const q = Math.max(1, Math.floor(Number(s.qty) || 1));
      for (let i = 0; i < q; i++) {
        pool.push({ ...s, instanceNum: i + 1 });
      }
    });

    regulars.forEach((s) => {
      // Allow up to qty (or 50 if unlimited/blank)
      const q = s.qty && Number(s.qty) > 0 ? Math.floor(Number(s.qty)) : 50;
      for (let i = 0; i < q; i++) {
        pool.push({ ...s, instanceNum: i + 1 });
      }
    });
    return pool;
  };

  const sorters = [
    (a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width) || b.length * b.width - a.length * a.width,
    (a, b) => b.length * b.width - a.length * a.width,
    (a, b) => (b.length + b.width) - (a.length + a.width),
  ];
  const splitRules = ['shorter_leftover', 'longer_leftover', 'horizontal', 'vertical'];

  let bestResult = null;

  for (const sorter of sorters) {
    for (const splitRule of splitRules) {
      const pool = buildStockPool();
      let remaining = [...expanded].sort(sorter);
      const usedSheets = [];

      for (const stock of pool) {
        if (remaining.length === 0) break;
        const attempt = packSingleSheet(stock, remaining, kerf, splitRule);
        if (attempt.placed.length > 0) {
          usedSheets.push({
            stock,
            placed: attempt.placed,
            freeRects: attempt.freeRects,
          });
          remaining = attempt.unplaced;
        }
      }

      const placedCount = expanded.length - remaining.length;
      const totalStockArea = usedSheets.reduce((sum, s) => sum + s.stock.length * s.stock.width, 0);
      const totalPartArea = usedSheets.reduce(
        (sum, s) => sum + s.placed.reduce((ps, p) => ps + p.w * p.h, 0),
        0
      );
      const wasteArea = totalStockArea - totalPartArea;

      const candidate = {
        usedSheets,
        unplaced: remaining,
        placedCount,
        sheetsCount: usedSheets.length,
        wasteArea,
        totalStockArea,
        totalPartArea,
      };

      if (
        !bestResult ||
        candidate.placedCount > bestResult.placedCount ||
        (candidate.placedCount === bestResult.placedCount && candidate.sheetsCount < bestResult.sheetsCount) ||
        (candidate.placedCount === bestResult.placedCount &&
          candidate.sheetsCount === bestResult.sheetsCount &&
          candidate.wasteArea < bestResult.wasteArea)
      ) {
        bestResult = candidate;
      }
    }
  }

  // Compute edge banding & usable offcuts
  let edgeBandingLength = 0;
  const formattedSheets = bestResult.usedSheets.map((s, idx) => {
    const stockArea = s.stock.length * s.stock.width;
    const usedArea = s.placed.reduce((acc, p) => acc + p.w * p.h, 0);
    const wastePct = stockArea > 0 ? ((stockArea - usedArea) / stockArea) * 100 : 0;

    s.placed.forEach((p) => {
      if (p.edgeTop) edgeBandingLength += p.length;
      if (p.edgeBottom) edgeBandingLength += p.length;
      if (p.edgeLeft) edgeBandingLength += p.width;
      if (p.edgeRight) edgeBandingLength += p.width;
    });

    const usableOffcuts = s.freeRects.filter(
      (r) => r.w >= minOffcutSize && r.h >= minOffcutSize
    );

    return {
      index: idx + 1,
      label: s.stock.label || (s.stock.isOffcut ? 'Scrap Offcut' : 'Sheet'),
      isOffcut: Boolean(s.stock.isOffcut),
      length: s.stock.length,
      width: s.stock.width,
      cost: Number(s.stock.cost) || 0,
      placed: s.placed,
      usableOffcuts,
      wastePct,
    };
  });

  const totalCost = formattedSheets.reduce((sum, s) => sum + s.cost, 0);
  const wastePct =
    bestResult.totalStockArea > 0
      ? ((bestResult.totalStockArea - bestResult.totalPartArea) / bestResult.totalStockArea) * 100
      : 0;

  return {
    sheets: formattedSheets,
    unplaced: bestResult.unplaced,
    summary: {
      totalParts: expanded.length,
      placedParts: bestResult.placedCount,
      sheetsUsed: formattedSheets.length,
      offcutsUsed: formattedSheets.filter((s) => s.isOffcut).length,
      totalStockArea: bestResult.totalStockArea,
      totalPartArea: bestResult.totalPartArea,
      wastePct,
      totalCost,
      edgeBandingLength,
    },
  };
}

/**
 * 1D Linear Board Optimizer (First-Fit Decreasing with kerf).
 * For dimensional lumber (2x4, 1x6, hardwood strips, trim).
 */
export function optimizeLinearCuts({
  cuts = [], // [{ id, label, length, qty }]
  stockBoards = [], // [{ id, label, length, qty, cost, isOffcut }]
  kerf = 0.125,
}) {
  const expanded = [];
  cuts.forEach((c, idx) => {
    const qty = Math.max(1, Math.floor(Number(c.qty) || 1));
    for (let i = 0; i < qty; i++) {
      expanded.push({
        id: `${c.id || idx}_${i + 1}`,
        label: c.label || `Cut ${idx + 1}`,
        length: Number(c.length),
        colorIndex: idx,
      });
    }
  });

  expanded.sort((a, b) => b.length - a.length);

  if (expanded.length === 0 || stockBoards.length === 0) {
    return {
      boards: [],
      unplaced: expanded,
      summary: { totalCuts: expanded.length, placedCuts: 0, boardsUsed: 0, wastePct: 0, totalCost: 0 },
    };
  }

  // Build board pool: offcuts first, then regular boards
  const pool = [];
  stockBoards
    .filter((b) => b.isOffcut)
    .forEach((b) => {
      const q = Math.max(1, Math.floor(Number(b.qty) || 1));
      for (let i = 0; i < q; i++) pool.push({ ...b });
    });
  stockBoards
    .filter((b) => !b.isOffcut)
    .forEach((b) => {
      const q = b.qty && Number(b.qty) > 0 ? Math.floor(Number(b.qty)) : 100;
      for (let i = 0; i < q; i++) pool.push({ ...b });
    });

  const activeBoards = [];
  const unplaced = [];

  for (const cut of expanded) {
    let placed = false;
    // Try existing open boards first (Best-Fit)
    let bestBoard = null;
    for (const b of activeBoards) {
      const needed = b.cuts.length > 0 ? cut.length + kerf : cut.length;
      if (b.remaining >= needed - EPS) {
        if (!bestBoard || b.remaining - needed < bestBoard.remaining - needed) {
          bestBoard = b;
        }
      }
    }

    if (bestBoard) {
      const offset = bestBoard.cuts.length > 0 ? kerf : 0;
      bestBoard.cuts.push({ ...cut, start: bestBoard.used + offset });
      bestBoard.used += offset + cut.length;
      bestBoard.remaining = bestBoard.length - bestBoard.used;
      placed = true;
    } else {
      // Pull next suitable board from pool
      const poolIdx = pool.findIndex((sb) => sb.length >= cut.length - EPS);
      if (poolIdx !== -1) {
        const sb = pool.splice(poolIdx, 1)[0];
        activeBoards.push({
          index: activeBoards.length + 1,
          label: sb.label || 'Board',
          isOffcut: Boolean(sb.isOffcut),
          length: sb.length,
          cost: Number(sb.cost) || 0,
          cuts: [{ ...cut, start: 0 }],
          used: cut.length,
          remaining: sb.length - cut.length,
        });
        placed = true;
      }
    }

    if (!placed) unplaced.push(cut);
  }

  const totalStockLen = activeBoards.reduce((s, b) => s + b.length, 0);
  const totalUsedLen = activeBoards.reduce(
    (s, b) => s + b.cuts.reduce((cs, c) => cs + c.length, 0),
    0
  );
  const totalCost = activeBoards.reduce((s, b) => s + b.cost, 0);
  const wastePct = totalStockLen > 0 ? ((totalStockLen - totalUsedLen) / totalStockLen) * 100 : 0;

  return {
    boards: activeBoards,
    unplaced,
    summary: {
      totalCuts: expanded.length,
      placedCuts: expanded.length - unplaced.length,
      boardsUsed: activeBoards.length,
      wastePct,
      totalCost,
    },
  };
}
