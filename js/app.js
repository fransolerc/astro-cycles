/**
 * @file Application Entry Point
 * Orchestrates modules, initializes the application, and manages integration.
 */

(function() {
  // --- MODULE INITIALIZATION ---
  const Config      = globalThis.AstroCfg;
  const Utils       = globalThis.AstroUtils;
  const UI          = globalThis.UIManager;
  const CanvasMgr   = globalThis.CanvasManager;
  const Handlers    = globalThis.EventHandlers;
  const CursorState = globalThis.CursorState;

  // localStorage can throw (blocked cookies, sandboxed iframes, private modes).
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* no persistence */ } }
  };

  // --- STATE INITIALIZATION ---
  const stateManager = new globalThis.StateManager({
    aspEn: Object.fromEntries(Config.ASPECTS.map(a => [a.angle, a.en])),
    pairs: [],
    pairData: [],
    colorIdx: 0,
    nColorIdx: 0,
    natalLons: null,
    cachedRaw: null
  });

  // --- RENDER COORDINATION ---

  /**
   * Re-renders all UI components when state changes.
   */
  function renderApp() {
    const state = stateManager.getState();

    UI.renderChips(
        state.pairs,
        Config,
        id => Handlers.removePair(id, stateManager),
        id => Handlers.togglePair(id, stateManager)
    );

    UI.renderAspBar(
        state.aspEn,
        Config,
        angle => Handlers.toggleAspect(angle, stateManager),
        (aspect, newScore) => Handlers.changeAspectScore(aspect, newScore, stateManager)
    );

    drawChart();
    updatePositions();
  }

  /**
   * Initiates canvas rendering.
   * stateManager is passed to setupCanvas so it can compute the dynamic
   * timeline height from the current visible planets.
   */
  function drawChart() {
    const canvasData = CanvasMgr.setupCanvas(stateManager);
    if (canvasData) {
      CanvasMgr.drawChart(canvasData, stateManager);
    }
  }

  // --- STATE LISTENERS ---

  stateManager.addEventListener('stateChange', () => {
    renderApp();
  });

  // --- CURSOR DATE / POSITIONS BAR ---

  const cv     = document.getElementById('cv');
  const tt     = document.getElementById('tt');
  const vline  = document.getElementById('vline');

  const cursor = new CursorState();

  /**
   * Current date range from the inputs.
   * @returns {{sJD: number, eJD: number}} NaN fields if the inputs are invalid.
   */
  function dateRange() {
    const Astro = globalThis.Astro;
    return {
      sJD: Astro.toJD(document.getElementById('sd').value),
      eJD: Astro.toJD(document.getElementById('ed').value)
    };
  }

  /**
   * Julian Day for an x coordinate relative to the canvas.
   * @param {number} mx - X relative to the canvas left edge.
   * @param {number} width - Canvas width in CSS pixels.
   * @returns {number|null} null if the date inputs are invalid.
   */
  function jdAtX(mx, width) {
    const { sJD, eJD } = dateRange();
    return CursorState.jdAtX(mx, width, sJD, eJD, Config.MARGIN_LEFT, Config.MARGIN_RIGHT);
  }

  /**
   * Repaints the positions bar for the pinned, hovered or default date.
   */
  function updatePositions() {
    const { sJD, eJD } = dateRange();
    const jd = cursor.current(CursorState.defaultJD(sJD, eJD));
    if (jd === null) return;
    UI.renderPositions(
        Utils.positionsAt(jd, globalThis.Astro, Config.PLANETS),
        Utils.fmtD(jd, true),
        cursor.pinned,
        Config
    );
  }

  // Smoothing is O(n × window); memoise it on the identity of cachedRaw and
  // the window, so the tooltip does not redo it on every mousemove.
  let smoothCache = { raw: null, w: null, scores: null };

  function smoothedScores(raw, w) {
    if (smoothCache.raw !== raw || smoothCache.w !== w) {
      smoothCache = { raw, w, scores: Utils.smoothArr(raw, w) };
    }
    return smoothCache.scores;
  }

  // --- MOUSE TOOLTIP LOGIC ---

  /**
   * Positions the tooltip safely within the viewport.
   * @param {MouseEvent|TouchEvent} e - The event object.
   * @param {boolean} isTouch - True if it's a touch event, false otherwise.
   */
  function positionTooltip(e, isTouch = false) {
    const state = stateManager.getState();
    const r  = cv.getBoundingClientRect();
    const pt = isTouch ? e.touches[0] : e;   // TouchEvent has no clientX/clientY
    const mx = pt.clientX - r.left;

    const canvasWidth = r.width;

    // Always check bounds and show/hide vline accordingly
    if (mx < Config.MARGIN_LEFT || mx > canvasWidth - Config.MARGIN_RIGHT) {
      tt.style.display   = 'none';
      vline.style.display = 'none';
      return;
    }

    // Show vline regardless of pairData
    vline.style.display = 'block';
    vline.style.left    = mx + 'px';

    const hJD = jdAtX(mx, canvasWidth);
    if (hJD === null) {
      tt.style.display = 'none';
      return;
    }

    // Positions do not depend on pairs, so update them before the pairData check
    cursor.setHover(hJD);
    updatePositions();

    // Only show tooltip if there's pairData
    if (!state.pairData.length) {
      tt.style.display = 'none';
      return;
    }

    const d      = new Date((hJD - 2440587.5) * 86400000);
    const padZero = n => String(n).padStart(2, '0');
    let html = `<div class="tt-date">${padZero(d.getUTCDate())}/${padZero(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}</div>`;

    // Pair angle lines
    state.pairData.filter(p => p.vis).forEach(pd => {
      if (!pd.pts?.length) return;
      const closestPoint = Utils.nearestByJD(pd.pts, hJD);
      const tag = pd.type === 'tn' ? '<span class="tt-tn">T→N</span> ' : '';
      html += `<div>${tag}<span style="color:${pd.col}">${Config.SYM[pd.p1]}${pd.p1}–${Config.SYM[pd.p2]}${pd.p2}${pd.type === 'tn' ? '(n)' : ''}</span> <span class="tt-angle">${closestPoint.a.toFixed(1)}°</span></div>`;
    });

    // Sign tooltip for timeline planets
    const tlPlanets = CanvasMgr._timelinePlanets(state.pairData, Config.PLANETS);
    if (tlPlanets.length) {
      const T = (hJD - 2451545) / 36525;
      html += '<div class="tt-index" style="margin-top:2px;padding-top:2px">';
      tlPlanets.forEach(pl => {
        const lon  = globalThis.Astro.getLon(pl, T);
        const sign = Math.floor(globalThis.Astro.n360(lon) / 30);
        const deg  = Math.floor(globalThis.Astro.n360(lon) % 30);
        html += `<span style="margin-right:8px">${Config.SYM[pl]}<span style="color:#9090c0">${Config.SIGNS[sign]}${deg}°</span></span>`;
      });
      html += '</div>';
    }

    // Index score
    if (state.cachedRaw) {
      const smoothing    = Number.parseInt(document.getElementById('sm-sl').value, 10) || 5;
      const scores       = smoothedScores(state.cachedRaw, smoothing);
      if (scores.length) {
        const closestScore = Utils.nearestByJD(scores, hJD);
        const col = closestScore.v > Config.SCORE_THRESHOLD_POS
            ? '#34d399'
            : (closestScore.v < Config.SCORE_THRESHOLD_NEG ? '#f87171' : '#fcd34d');
        html += `<div class="tt-index">Index: <span style="color:${col}">${closestScore.v.toFixed(2)}</span></div>`;
      }
    }

    tt.innerHTML       = html;
    tt.style.display   = 'block';

    // Calculate tooltip position relative to the viewport
    let viewportLeft = pt.clientX + (isTouch ? 20 : 12);
    let viewportTop  = pt.clientY + (isTouch ? -40 : -8);

    // Get tooltip dimensions (must be visible to get correct dimensions)
    const tooltipWidth  = tt.offsetWidth;
    const tooltipHeight = tt.offsetHeight;

    // Adjust if tooltip goes off right edge of the viewport
    if (viewportLeft + tooltipWidth > window.innerWidth) {
      viewportLeft = pt.clientX - tooltipWidth - (isTouch ? 20 : 12); // Position to the left of cursor
    }
    // Adjust if tooltip goes off left edge of the viewport
    if (viewportLeft < 0) {
      viewportLeft = pt.clientX + (isTouch ? 20 : 12); // Fallback to right if it goes off left
    }

    // Adjust if tooltip goes off bottom edge of the viewport
    if (viewportTop + tooltipHeight > window.innerHeight) {
      viewportTop = pt.clientY - tooltipHeight - (isTouch ? -40 : -8); // Position above cursor
    }
    // Adjust if tooltip goes off top edge of the viewport
    if (viewportTop < 0) {
      viewportTop = pt.clientY + (isTouch ? -40 : -8); // Fallback to below if it goes off top
    }

    tt.style.left = viewportLeft + 'px';
    tt.style.top  = viewportTop + 'px';
  }

  if (cv && tt && vline) {
    cv.addEventListener('mouseenter', () => {
      vline.style.display = 'block';
    });

    cv.addEventListener('mousemove', e => positionTooltip(e, false));

    cv.addEventListener('mouseleave', () => {
      tt.style.display    = 'none';
      vline.style.display = 'none';
      cursor.clearHover();
      updatePositions();
    });

    // Click pins the date shown in the positions bar; another click releases it.
    // A tap on touch screens also fires click, so this works on mobile too.
    cv.addEventListener('click', e => {
      const r  = cv.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const inPlot = mx >= Config.MARGIN_LEFT && mx <= r.width - Config.MARGIN_RIGHT;
      cursor.toggle(inPlot ? jdAtX(mx, r.width) : null);
      updatePositions();
    });

    // Touch support for mobile - Removed e.preventDefault() to allow page scroll
    cv.addEventListener('touchstart', () => {
      vline.style.display = 'block';
    }, { passive: true });

    cv.addEventListener('touchmove', e => positionTooltip(e, true), { passive: true });

    cv.addEventListener('touchend', () => {
      tt.style.display    = 'none';
      vline.style.display = 'none';
      cursor.clearHover();
      updatePositions();
    }, { passive: true });
  }

  // --- EVENT LISTENERS ---

  UI.initPlanetSelects(Config.PLANETS, Config);

  document.getElementById('np1').value = 'Jupiter';
  document.getElementById('np2').value = 'Saturn';
  document.getElementById('tp1').value = 'Saturn';
  document.getElementById('tp2').value = 'Mars';

  document.getElementById('mode-sel').addEventListener('change', () => {
    Handlers.runCalc(stateManager);
  });

  ['sd', 'ed'].forEach(id => {
    document.getElementById(id).addEventListener('change', () => {
      // A pinned date may fall outside the new range
      cursor.clearPin();
      updatePositions();
      Handlers.runCalc(stateManager);
    });
  });

  document.getElementById('btn-calc').addEventListener('click', () => {
    Handlers.runCalc(stateManager);
  });

  document.getElementById('btn-add-tt').addEventListener('click', () => {
    Handlers.addPairTT(null, null, stateManager);
  });

  document.getElementById('btn-add-outer').addEventListener('click', () => {
    Handlers.add10Externos(stateManager);
  });

  document.getElementById('btn-add-tn').addEventListener('click', () => {
    Handlers.addPairTN(stateManager);
  });

  document.getElementById('btn-calc-natal').addEventListener('click', () => {
    Handlers.calcNatal(stateManager);
  });

  document.getElementById('orb-sl').addEventListener('input', function() {
    document.getElementById('orb-v').textContent = this.value + '°';
    this.setAttribute('aria-valuenow', this.value);
    stateManager.setState({ cachedRaw: null });
  });

  document.getElementById('sm-sl').addEventListener('input', function() {
    document.getElementById('sm-v').textContent = this.value + 'pts';
    this.setAttribute('aria-valuenow', this.value);
    drawChart();
  });

  // A resize fires many times per gesture, and on mobile also when the URL bar
  // shows or hides (height only, which does not change the chart). Redraw at
  // most once per frame, and only if the chart's width actually changed.
  const chartWrap = document.getElementById('cwrap');
  let lastChartWidth = chartWrap ? chartWrap.clientWidth : 0;
  let resizeFrame = 0;

  window.addEventListener('resize', () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      const width = chartWrap ? chartWrap.clientWidth : 0;
      if (width === lastChartWidth) return;
      lastChartWidth = width;
      drawChart();
    });
  });

  // --- INITIALIZATION ---

  // Onboarding panel
  const obPanel = document.getElementById('ob-panel');
  const obDismiss = document.getElementById('ob-dismiss');
  if (obPanel) {
    if (store.get('ob-dismissed')) {
      obPanel.classList.add('ob-hidden');
    }
    obDismiss.addEventListener('click', () => {
      obPanel.classList.add('ob-hidden');
      store.set('ob-dismissed', '1');
    });
  }
  renderApp();
  Handlers.addPairTT('Jupiter', 'Saturn', stateManager);
  Handlers.runCalc(stateManager);
})();