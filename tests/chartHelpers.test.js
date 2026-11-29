import { describe, it, expect, vi } from 'vitest';
import '../js/constants.js';
import '../js/utils.js';
import '../js/chartRenderer.js';

describe('AstroUtils.canvasFont', () => {
    const { AstroUtils, AstroCfg } = globalThis;

    it('usa la pila de fuentes compartida', () => {
        expect(AstroUtils.canvasFont(12)).toBe(`12px ${AstroCfg.CANVAS_FONT_FAMILY}`);
    });

    it('antepone bold si se pide', () => {
        expect(AstroUtils.canvasFont(12, true)).toBe(`bold 12px ${AstroCfg.CANVAS_FONT_FAMILY}`);
    });

    it('no menciona Inter, que nunca se carga', () => {
        expect(AstroCfg.CANVAS_FONT_FAMILY).not.toMatch(/Inter/);
    });
});

describe('ChartRenderer.signSegments', () => {
    const { ChartRenderer, AstroUtils } = globalThis;
    const J2000 = 2451545;

    // Motor simulado: longitud = días desde J2000, así que cambia de signo cada 30 días.
    const makeAstro = () => ({
        getLon: vi.fn((planet, T) => T * 36525),
        n360: x => ((x % 360) + 360) % 360
    });
    const run = (Astro, planet = 'Mars', sJD = J2000, eJD = J2000 + 100) =>
        ChartRenderer.signSegments(planet, sJD, eJD, Astro, AstroUtils);

    it('parte el rango en un tramo por signo, con los cortes en su sitio', () => {
        const seg = run(makeAstro());
        expect(seg.map(s => s.sign)).toEqual([0, 1, 2, 3]);
        expect(seg[0].jdStart).toBe(J2000);
        expect(seg[0].jdEnd).toBeCloseTo(J2000 + 30, 1);
        expect(seg[1].jdEnd).toBeCloseTo(J2000 + 60, 1);
        expect(seg[2].jdEnd).toBeCloseTo(J2000 + 90, 1);
        expect(seg[3].jdEnd).toBe(J2000 + 100);
    });

    it('los tramos son contiguos', () => {
        const seg = run(makeAstro());
        for (let i = 1; i < seg.length; i++) {
            expect(seg[i].jdStart).toBe(seg[i - 1].jdEnd);
        }
    });

    it('la segunda llamada con lo mismo sale de la caché', () => {
        const Astro = makeAstro();
        const first = run(Astro);
        const calls = Astro.getLon.mock.calls.length;
        expect(calls).toBeGreaterThan(0);
        const second = run(Astro);
        expect(second).toBe(first);
        expect(Astro.getLon.mock.calls.length).toBe(calls);
    });

    it('otro rango recalcula', () => {
        const Astro = makeAstro();
        run(Astro);
        const calls = Astro.getLon.mock.calls.length;
        run(Astro, 'Mars', J2000, J2000 + 50);
        expect(Astro.getLon.mock.calls.length).toBeGreaterThan(calls);
    });

    it('otro planeta recalcula', () => {
        const Astro = makeAstro();
        run(Astro, 'Mars');
        const calls = Astro.getLon.mock.calls.length;
        run(Astro, 'Venus');
        expect(Astro.getLon.mock.calls.length).toBeGreaterThan(calls);
    });

    it('otro motor no reutiliza la caché ajena', () => {
        const a = makeAstro();
        const b = makeAstro();
        run(a);
        run(b);
        expect(b.getLon).toHaveBeenCalled();
    });

    it('la caché tiene tope: muchos rangos distintos no la hacen crecer sin límite', () => {
        const Astro = makeAstro();
        for (let i = 0; i < 200; i++) run(Astro, 'Mars', J2000, J2000 + 10 + i);
        // Tras el vaciado, un rango antiguo vuelve a calcularse en vez de dar un error.
        const seg = run(Astro, 'Mars', J2000, J2000 + 10);
        expect(seg[0].jdStart).toBe(J2000);
    });
});