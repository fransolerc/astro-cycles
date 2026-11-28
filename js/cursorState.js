/**
 * @file Cursor Date State Module
 * Which date the positions bar shows: the pinned one, the one under the
 * cursor, or a default. Pure logic, no DOM access: the caller reads the
 * inputs and passes the values in, so everything here can be tested.
 */

globalThis.CursorState = class CursorState {
    constructor() {
        this.pinnedJD = null; // date pinned with a click
        this.hoverJD  = null; // date under the cursor
    }

    /** @returns {boolean} Whether a date is currently pinned. */
    get pinned() {
        return this.pinnedJD !== null;
    }

    /** @param {number|null} jd - Julian Day under the cursor. */
    setHover(jd) {
        this.hoverJD = jd;
    }

    clearHover() {
        this.hoverJD = null;
    }

    clearPin() {
        this.pinnedJD = null;
    }

    /**
     * Click behaviour: releases the pin if there is one, otherwise pins `jd`.
     * A null or non-finite `jd` never pins.
     * @param {number|null} jd - Julian Day at the click, null if outside the plot.
     * @returns {boolean} Whether a date is pinned afterwards.
     */
    toggle(jd) {
        if (this.pinned) {
            this.pinnedJD = null;
            return false;
        }
        if (jd === null || !Number.isFinite(jd)) return false;
        this.pinnedJD = jd;
        return true;
    }

    /**
     * Date to show: pinned, else hovered, else the fallback.
     * @param {number|null} fallback - Date used when nothing is pinned or hovered.
     * @returns {number|null}
     */
    current(fallback) {
        return this.pinnedJD ?? this.hoverJD ?? fallback;
    }

    /**
     * Julian Day for an x coordinate relative to the canvas.
     * @param {number} mx - X relative to the canvas left edge.
     * @param {number} width - Canvas width in CSS pixels.
     * @param {number} sJD - Start of the range.
     * @param {number} eJD - End of the range.
     * @param {number} marginLeft - Left margin of the plot.
     * @param {number} marginRight - Right margin of the plot.
     * @returns {number|null} null if the range or the plot width is not usable.
     */
    static jdAtX(mx, width, sJD, eJD, marginLeft, marginRight) {
        if (!Number.isFinite(sJD) || !Number.isFinite(eJD)) return null;
        const iw = width - marginLeft - marginRight;
        if (!(iw > 0)) return null;
        return sJD + (mx - marginLeft) / iw * (eJD - sJD);
    }

    /**
     * Date shown when nothing is pinned or hovered: today, clamped to the range.
     * @param {number} sJD - Start of the range.
     * @param {number} eJD - End of the range.
     * @param {number} [nowMs=Date.now()] - Current time in ms (injectable for tests).
     * @returns {number|null} null if the range is not usable.
     */
    static defaultJD(sJD, eJD, nowMs = Date.now()) {
        if (!Number.isFinite(sJD) || !Number.isFinite(eJD)) return null;
        const today = nowMs / 86400000 + 2440587.5;
        return Math.min(Math.max(today, sJD), eJD);
    }
};