/**
 * Utility functions for astronomical and chart calculations.
 * @namespace AstroUtils
 */
const Config = globalThis.AstroCfg;
globalThis.AstroUtils = {
  /**
   * Format a Julian Day number into a short date string (DD/MM/YY).
   * @param {number} jd - Julian Day number.
   * @param {boolean} [fullYear=false] - Use a four-digit year (DD/MM/YYYY).
   * @returns {string} Formatted date.
   */
  fmtD: (jd, fullYear = false) => {
    const d = new Date((jd - 2440587.5) * 86400000);
    const p = (n) => String(n).padStart(2, '0');
    const y = fullYear ? String(d.getUTCFullYear()) : d.getUTCFullYear().toString().slice(2);
    return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${y}`;
  },

  /**
   * Convert longitude to a zodiacal sign representation.
   * @param {number} lon - Ecliptic longitude in degrees (0-360).
   * @param {Object} Astro - Astronomical calculation engine.
   * @param {string[]} signs - Array of zodiac symbols.
   * @returns {string} Sign symbol and degrees (e.g., ♈15°).
   */
  signOf: (lon, Astro, signs) => {
    const s = Math.floor(Astro.n360(lon) / 30);
    return signs[s] + (Math.floor(Astro.n360(lon) % 30)) + '°';
  },

  /**
   * Sign, degree and retrograde flag of each planet at a given instant.
   * Independent of pairs and aspects.
   * @param {number} jd - Julian Day.
   * @param {Object} Astro - Astronomical calculation engine.
   * @param {string[]} planets - Planet names, in display order.
   * @returns {Array<{planet: string, sign: number, deg: number, retro: boolean}>}
   */
  positionsAt: (jd, Astro, planets) => {
    const T = (jd - 2451545) / 36525;
    return planets.map(planet => {
      const lon = Astro.n360(Astro.getLon(planet, T));
      return {
        planet,
        sign: Math.floor(lon / 30),
        deg: Math.floor(lon % 30),
        retro: Astro.isRetro(planet, T)
      };
    });
  },

  /**
   * Calculate step size for orbital calculations based on planetary speed.
   * @param {string} planet - Planet name.
   * @returns {number} Step size in days.
   */
  stepFor: (planet) => {
    const fastPlanets = { 'Moon': 0.2, 'Mercury': 0.4, 'Venus': 0.4 };
    const mediumPlanets = { 'Sun': 0.8, 'Mars': 0.8 };
    const slowPlanets = { 'Jupiter': 2, 'Saturn': 2 };

    return fastPlanets[planet] || mediumPlanets[planet] || slowPlanets[planet] || 5;
  },

  /**
   * CSS font shorthand for canvas text, built on the shared font stack.
   * @param {number} px - Font size in pixels.
   * @param {boolean} [bold=false] - Use bold weight.
   * @returns {string}
   */
  canvasFont: (px, bold = false) => `${bold ? 'bold ' : ''}${px}px ${Config.CANVAS_FONT_FAMILY}`,

  /**
   * Smooth an array of data points using a simple moving average.
   * @param {Array<{jd: number, v: number}>} arr - Raw data points.
   * @param {number} windowPoints - Window size for smoothing in number of points.
   * @returns {Array<{jd: number, v: number}>} Smoothed data points.
   */
  smoothArr: (arr, windowPoints) => {
    if (!arr?.length) return arr;
    const w = Math.max(1, windowPoints);
    return arr.map((pt, i) => {
      const lo = Math.max(0, i - w), hi = Math.min(arr.length - 1, i + w);
      let sum = 0, n = 0;
      for (let k = lo; k <= hi; k++) { sum += arr[k].v; n++; }
      return { jd: pt.jd, v: sum / n };
    });
  },

  /**
   * Closest point of a uniformly sampled series ({jd, ...}) to a Julian Day.
   * O(1): derives the index from the step instead of scanning the array.
   * Requires a constant step between points, as in the series produced by
   * AstroCalculator (calcSeriesTT, calcSeriesTN, calcRawScores).
   * @param {Array<{jd: number}>} arr - Series with constant step.
   * @param {number} jd - Target Julian Day.
   * @returns {{jd: number}|undefined} The nearest point, clamped to the ends;
   *   undefined for an empty series.
   */
  nearestByJD: (arr, jd) => {
    const n = arr.length;
    if (n < 2) return arr[0];
    const step = (arr[n - 1].jd - arr[0].jd) / (n - 1);
    const i = Math.round((jd - arr[0].jd) / step);
    return arr[Math.min(n - 1, Math.max(0, i))];
  },

  /**
   * Distribute labels vertically to prevent overlap.
   * @param {Array<Object>} candidates - Label objects with x coordinate.
   * @returns {Array<Object>} Label objects with assigned row index.
   */
  placeLabels: (candidates) => {
    const placed = [];
    candidates.forEach(c => {
      let row = 0, ok = false;
      while (!ok) {
        ok = !placed.some(p => p.row === row && Math.abs(p.x - c.x) < Config.LABEL_MIN_DISTANCE);
        if (!ok) row++;
        if (row > 5) break;
      }
      placed.push({ ...c, row });
    });
    return placed;
  },

  /**
   * Valores de la diferencia con signo (0–360) que equivalen a un aspecto.
   * Un aspecto θ se da en θ y en su espejo 360-θ; 0° y 180° son su propio espejo.
   * @param {number} angle - Ángulo del aspecto (0–180).
   * @returns {number[]} Uno o dos objetivos en 0–360.
   */
  aspectTargets: (angle) => (angle === 0 || angle === 180 ? [angle] : [angle, 360 - angle]),
};