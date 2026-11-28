import { describe, it, expect } from 'vitest';
import '../js/cursorState.js';

describe('CursorState', () => {
    const { CursorState } = globalThis;

    describe('jdAtX', () => {
        // Rango de 1000 días, canvas de 508 px con márgenes 48 y 8: zona útil de 452 px.
        const jd = mx => CursorState.jdAtX(mx, 508, 2451545, 2452545, 48, 8);

        it('el margen izquierdo es el inicio del rango', () => {
            expect(jd(48)).toBeCloseTo(2451545, 6);
        });

        it('el borde derecho de la zona útil es el final del rango', () => {
            expect(jd(500)).toBeCloseTo(2452545, 6);
        });

        it('el punto medio es la mitad del rango', () => {
            expect(jd(274)).toBeCloseTo(2452045, 6);
        });

        it('devuelve null si el rango no es finito', () => {
            expect(CursorState.jdAtX(100, 508, NaN, 2452545, 48, 8)).toBeNull();
            expect(CursorState.jdAtX(100, 508, 2451545, Infinity, 48, 8)).toBeNull();
        });

        it('devuelve null si no hay zona útil', () => {
            expect(CursorState.jdAtX(10, 56, 2451545, 2452545, 48, 8)).toBeNull();
            expect(CursorState.jdAtX(10, 0, 2451545, 2452545, 48, 8)).toBeNull();
        });
    });

    describe('defaultJD', () => {
        const sJD = 2451545;   // 2000-01-01 12:00 UTC
        const eJD = 2452545;
        const at = ms => CursorState.defaultJD(sJD, eJD, ms);

        it('hoy, si cae dentro del rango', () => {
            const ms = Date.UTC(2001, 0, 1, 12);
            expect(at(ms)).toBeCloseTo(ms / 86400000 + 2440587.5, 6);
        });

        it('se queda en el inicio si hoy es anterior', () => {
            expect(at(Date.UTC(1990, 0, 1))).toBe(sJD);
        });

        it('se queda en el final si hoy es posterior', () => {
            expect(at(Date.UTC(2100, 0, 1))).toBe(eJD);
        });

        it('devuelve null si el rango no es finito', () => {
            expect(CursorState.defaultJD(NaN, eJD, 0)).toBeNull();
            expect(CursorState.defaultJD(sJD, NaN, 0)).toBeNull();
        });
    });

    describe('estado', () => {
        it('empieza sin fijar y sin hover', () => {
            const c = new CursorState();
            expect(c.pinned).toBe(false);
            expect(c.current(null)).toBeNull();
        });

        it('current usa el fallback si no hay nada', () => {
            expect(new CursorState().current(123)).toBe(123);
        });

        it('el hover manda sobre el fallback', () => {
            const c = new CursorState();
            c.setHover(50);
            expect(c.current(123)).toBe(50);
        });

        it('la fecha fijada manda sobre el hover', () => {
            const c = new CursorState();
            c.setHover(50);
            c.toggle(70);
            expect(c.current(123)).toBe(70);
        });

        it('el hover sigue guardándose mientras hay una fecha fijada', () => {
            const c = new CursorState();
            c.toggle(70);
            c.setHover(50);
            c.clearPin();
            expect(c.current(123)).toBe(50);
        });

        it('clearHover vuelve al fallback', () => {
            const c = new CursorState();
            c.setHover(50);
            c.clearHover();
            expect(c.current(123)).toBe(123);
        });
    });

    describe('toggle', () => {
        it('el primer click fija la fecha', () => {
            const c = new CursorState();
            expect(c.toggle(70)).toBe(true);
            expect(c.pinned).toBe(true);
            expect(c.pinnedJD).toBe(70);
        });

        it('el segundo click la libera, sin fijar la nueva', () => {
            const c = new CursorState();
            c.toggle(70);
            expect(c.toggle(90)).toBe(false);
            expect(c.pinned).toBe(false);
        });

        it('un click fuera de la zona útil (null) no fija nada', () => {
            const c = new CursorState();
            expect(c.toggle(null)).toBe(false);
            expect(c.pinned).toBe(false);
        });

        it('un click fuera de la zona útil libera una fecha ya fijada', () => {
            const c = new CursorState();
            c.toggle(70);
            expect(c.toggle(null)).toBe(false);
            expect(c.pinned).toBe(false);
        });

        it('no fija valores no finitos', () => {
            const c = new CursorState();
            expect(c.toggle(NaN)).toBe(false);
            expect(c.pinned).toBe(false);
        });

        it('clearPin suelta la fecha', () => {
            const c = new CursorState();
            c.toggle(70);
            c.clearPin();
            expect(c.pinned).toBe(false);
        });
    });
});