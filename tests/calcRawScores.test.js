import { describe, it, expect } from 'vitest';
import '../js/constants.js';
import '../js/astronomy.js';
import '../js/utils.js';
import '../js/astroCalculator.js';

describe('AstroCalculator.calcRawScores', () => {
    const { AstroCalculator, Astro } = globalThis;

    // Motor simulado: longitudes fijas por planeta, sep180 real.
    const engine = lons => ({
        getLon: p => lons[p],
        sep180: (a, b) => Astro.sep180(a, b)
    });

    const trine  = { angle: 120, score: 1,  w: 1.2 };
    const square = { angle: 90,  score: -1, w: 1 };
    const conj   = { angle: 0,   score: 0,  w: 1 };
    const aspects = [conj, square, trine];
    const allOn = { 0: true, 90: true, 120: true };

    const pairTT = (extra = {}) => ({ id: 1, vis: true, type: 'tt', p1: 'A', p2: 'B', ...extra });
    const run = (pairData, lons, { aspEn = allOn, orb = 7, sJD = 0, eJD = 10 } = {}) =>
        AstroCalculator.calcRawScores(sJD, eJD, pairData, aspEn, orb, engine(lons), aspects);

    describe('valor del índice', () => {
        it('un aspecto exacto aporta score × peso', () => {
            const r = run([pairTT()], { A: 0, B: 120 });
            expect(r[0].v).toBeCloseTo(1.2, 10); // 1 × 1.2 × cos(0)
        });

        it('un aspecto negativo resta', () => {
            const r = run([pairTT()], { A: 0, B: 90 });
            expect(r[0].v).toBeCloseTo(-1, 10);
        });

        it('fuera de orbe no aporta nada', () => {
            const r = run([pairTT()], { A: 0, B: 128 }); // dev 8 > orbe 7
            expect(r[0].v).toBe(0);
        });

        it('en el límite del orbe la contribución es prácticamente nula', () => {
            const r = run([pairTT()], { A: 0, B: 127 }); // dev = orbe
            expect(r[0].v).toBeCloseTo(0, 10);
        });

        it('la proximidad decae con el coseno: a medio orbe, cos(π/4)', () => {
            const r = run([pairTT()], { A: 0, B: 123.5 }); // dev 3.5 = orbe/2
            expect(r[0].v).toBeCloseTo(1.2 * Math.cos(Math.PI / 4), 10);
        });

        it('es simétrico: 240° cuenta como el trígono de 120°', () => {
            const r = run([pairTT()], { A: 0, B: 240 });
            expect(r[0].v).toBeCloseTo(1.2, 10);
        });

        it('una conjunción con score 0 no mueve el índice', () => {
            const r = run([pairTT()], { A: 50, B: 50 });
            expect(r[0].v).toBe(0);
        });

        it('suma los pares visibles', () => {
            const pd = [
                pairTT({ id: 1, p1: 'A', p2: 'B' }), // trígono exacto: +1.2
                pairTT({ id: 2, p1: 'A', p2: 'C' })  // cuadratura exacta: -1
            ];
            const r = run(pd, { A: 0, B: 120, C: 90 });
            expect(r[0].v).toBeCloseTo(0.2, 10);
        });
    });

    describe('qué se incluye', () => {
        it('ignora los pares ocultos', () => {
            const r = run([pairTT({ vis: false })], { A: 0, B: 120 });
            expect(r[0].v).toBe(0);
        });

        it('ignora los aspectos desactivados', () => {
            const r = run([pairTT()], { A: 0, B: 120 }, { aspEn: { 0: true, 90: true, 120: false } });
            expect(r[0].v).toBe(0);
        });

        it('sin pares visibles devuelve una serie de ceros', () => {
            const r = run([], { A: 0, B: 120 });
            expect(r.length).toBeGreaterThan(0);
            expect(r.every(s => s.v === 0)).toBe(true);
        });

        it('un par T-N usa natalLon y no la longitud de p2', () => {
            const pd = [{ id: 1, vis: true, type: 'tn', p1: 'A', p2: 'B', natalLon: 120 }];
            // B (transitando) está en 0: si se usara, el par daría conjunción (0).
            const r = run(pd, { A: 0, B: 0 });
            expect(r[0].v).toBeCloseTo(1.2, 10);
        });

        it('el orbe se aplica tal cual: orbe menor deja fuera lo que uno mayor incluye', () => {
            const lons = { A: 0, B: 123.5 }; // dev 3.5
            expect(run([pairTT()], lons, { orb: 7 })[0].v).toBeGreaterThan(0);
            expect(run([pairTT()], lons, { orb: 3 })[0].v).toBe(0);
        });
    });

    describe('muestreo', () => {
        it('rangos cortos usan paso de 1 día', () => {
            const r = run([pairTT()], { A: 0, B: 0 }, { sJD: 0, eJD: 100 });
            expect(r).toHaveLength(101);
            expect(r[1].jd - r[0].jd).toBe(1);
        });

        it('rangos largos usan ~1000 muestras', () => {
            const r = run([pairTT()], { A: 0, B: 0 }, { sJD: 0, eJD: 2000 });
            expect(r).toHaveLength(1001);
            expect(r[1].jd - r[0].jd).toBe(2);
        });

        it('la serie empieza en sJD', () => {
            const r = run([pairTT()], { A: 0, B: 0 }, { sJD: 2451545, eJD: 2451555 });
            expect(r[0].jd).toBe(2451545);
        });
    });
});