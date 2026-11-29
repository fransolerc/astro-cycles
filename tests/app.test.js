import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Vitest se ejecuta desde la raíz del proyecto (donde está vitest.config.js).
const ROOT = process.cwd();

// Estos tests arrancan app.js de verdad: el <body> real de index.html, los
// scripts en el orden de index.html y un canvas simulado. No miden píxeles ni
// layout (jsdom no tiene), pero cazan fallos de cableado: ids que faltan,
// scripts sin cargar, excepciones al arrancar y eventos mal conectados.

const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const bodyHtml = html
    .match(/<body>([\s\S]*)<\/body>/)[1]
    .replace(/<script[\s\S]*?<\/script>/g, '');
const SCRIPTS = [...html.matchAll(/<script src="js\/([^"]+)"/g)].map(m => m[1]);

// Un contexto de canvas que acepta cualquier llamada y asignación.
const makeCtx = () => new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (t[k] = vi.fn())),
    set: (t, k, v) => { t[k] = v; return true; }
});

const NOW = new Date('2027-06-01T12:00:00Z');
const DEFAULT_DATE = '01/06/2027'; // "hoy", dentro del rango por defecto 2026–2030

// Canvas de 700 px con márgenes 48/8: x = 370 cae justo en el centro del rango.
const MID_X = 370;

const boot = async () => {
    vi.resetModules();
    document.body.innerHTML = bodyHtml;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeCtx());
    for (const file of SCRIPTS) {
        await import(`../js/${file.replace(/\.js$/, '')}.js`);
    }
    const cv = document.getElementById('cv');
    cv.getBoundingClientRect = () => ({
        left: 0, top: 0, right: 700, bottom: 400, width: 700, height: 400, x: 0, y: 0
    });
    return cv;
};

const mouse = (cv, type, clientX, clientY = 100) =>
    cv.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY }));

const touch = (cv, type, clientX, clientY = 100) => {
    const ev = new Event(type, { bubbles: true });
    Object.defineProperty(ev, 'touches', { value: [{ clientX, clientY }] });
    cv.dispatchEvent(ev);
};

const posDate = () => document.querySelector('.pos-date');
const posHint = () => document.querySelector('.pos-hint');

// app.js registra listeners en window (resize) en cada arranque. window sobrevive
// a los tests, así que se retiran al acabar o se acumulan y saltan todos a la vez.
const windowListeners = [];

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const add = window.addEventListener;
    vi.spyOn(window, 'addEventListener').mockImplementation(function (type, fn, opts) {
        if (type === 'resize') windowListeners.push([type, fn, opts]);
        return add.call(this, type, fn, opts);
    });
});

afterEach(() => {
    windowListeners.splice(0).forEach(([type, fn, opts]) => window.removeEventListener(type, fn, opts));
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    document.body.innerHTML = '';
});

describe('index.html', () => {
    it('carga todos los scripts de js/, con app.js el último', () => {
        const files = readdirSync(join(ROOT, 'js'))
            .filter(f => f.endsWith('.js'))
            .sort();
        expect([...SCRIPTS].sort()).toEqual(files);
        expect(SCRIPTS.at(-1)).toBe('app.js');
    });
});

describe('arranque', () => {
    it('arranca sin lanzar y deja el par Júpiter–Saturno en el gráfico', async () => {
        await boot();
        vi.advanceTimersByTime(10);
        expect(document.querySelectorAll('#pairs-bar .chip')).toHaveLength(1);
        expect(document.getElementById('stat').textContent).toContain('1 PAIR(S)');
        expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalled();
    });

    it('pinta la barra de posiciones con los diez planetas y la fecha de hoy', async () => {
        await boot();
        expect(document.querySelectorAll('#pos-bar .pos-item')).toHaveLength(10);
        expect(posDate().textContent).toBe(DEFAULT_DATE);
        expect(posHint().textContent).toBe('click chart to pin');
    });

    it('con localStorage bloqueado arranca igual y muestra el onboarding', async () => {
        const blocked = () => { throw new Error('blocked'); };
        vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
        await boot();
        expect(document.getElementById('ob-panel').classList.contains('ob-hidden')).toBe(false);
        expect(document.querySelectorAll('#pairs-bar .chip')).toHaveLength(1);
        expect(() => document.getElementById('ob-dismiss').click()).not.toThrow();
    });

    it('recuerda el onboarding descartado', async () => {
        await boot();
        document.getElementById('ob-dismiss').click();
        expect(localStorage.getItem('ob-dismissed')).toBe('1');
        await boot();
        expect(document.getElementById('ob-panel').classList.contains('ob-hidden')).toBe(true);
    });
});

describe('cursor y barra de posiciones', () => {
    it('la fecha sigue al ratón y vuelve a hoy al salir', async () => {
        const cv = await boot();
        mouse(cv, 'mousemove', MID_X);
        expect(posDate().textContent).toMatch(/^\d\d\/\d\d\/2028$/);
        mouse(cv, 'mouseleave', MID_X);
        expect(posDate().textContent).toBe(DEFAULT_DATE);
    });

    it('un click fija la fecha y otro la libera', async () => {
        const cv = await boot();
        mouse(cv, 'mousemove', MID_X);
        mouse(cv, 'click', MID_X);
        const pinned = posDate().textContent;
        expect(posDate().classList.contains('pinned')).toBe(true);
        expect(posHint().textContent).toBe('click chart to unpin');

        mouse(cv, 'mousemove', 100); // mover el ratón no cambia la fecha fijada
        expect(posDate().textContent).toBe(pinned);

        mouse(cv, 'click', 100);
        expect(posDate().classList.contains('pinned')).toBe(false);
    });

    it('un click en el margen no fija nada', async () => {
        const cv = await boot();
        mouse(cv, 'click', 10);
        expect(posDate().classList.contains('pinned')).toBe(false);
    });

    it('cambiar el rango suelta la fecha fijada', async () => {
        const cv = await boot();
        mouse(cv, 'click', MID_X);
        expect(posDate().classList.contains('pinned')).toBe(true);

        const sd = document.getElementById('sd');
        sd.value = '2026-06-01';
        sd.dispatchEvent(new Event('change', { bubbles: true }));
        vi.advanceTimersByTime(10);
        expect(posDate().classList.contains('pinned')).toBe(false);
    });
});

describe('tooltip', () => {
    it('con el ratón se coloca junto al cursor', async () => {
        const cv = await boot();
        mouse(cv, 'mousemove', MID_X, 100);
        const tt = document.getElementById('tt');
        expect(tt.style.display).toBe('block');
        expect(tt.style.left).toBe(`${MID_X + 12}px`);
        expect(tt.style.top).toBe('92px');
    });

    it('con el dedo se coloca junto al toque, no en NaNpx', async () => {
        const cv = await boot();
        touch(cv, 'touchmove', MID_X, 100);
        const tt = document.getElementById('tt');
        expect(tt.style.display).toBe('block');
        expect(tt.style.left).toBe(`${MID_X + 20}px`);
        expect(tt.style.top).toBe('60px');
        expect(posDate().textContent).toMatch(/^\d\d\/\d\d\/2028$/);
    });

    it('se oculta al soltar el dedo y la barra vuelve a hoy', async () => {
        const cv = await boot();
        touch(cv, 'touchmove', MID_X);
        cv.dispatchEvent(new Event('touchend', { bubbles: true }));
        expect(document.getElementById('tt').style.display).toBe('none');
        expect(posDate().textContent).toBe(DEFAULT_DATE);
    });
});

describe('botones y controles', () => {
    const click = id => document.getElementById(id).click();
    const chips = () => document.querySelectorAll('#pairs-bar .chip');

    it('Add 10 Outer completa los diez pares exteriores', async () => {
        await boot();
        click('btn-add-outer');
        expect(chips()).toHaveLength(10); // Júpiter–Saturno ya estaba
    });

    it('Add Transit-Transit añade el par elegido', async () => {
        await boot();
        document.getElementById('np1').value = 'Mars';
        document.getElementById('np2').value = 'Venus';
        click('btn-add-tt');
        expect(chips()).toHaveLength(2);
    });

    it('Calculate Natal pinta la natal y habilita Add Transit-Natal', async () => {
        await boot();
        click('btn-add-tn');
        expect(document.getElementById('stat').textContent).toContain('First calculate the natal');
        click('btn-calc-natal');
        expect(document.querySelectorAll('#natal-tag .natal-item')).toHaveLength(10);
        click('btn-add-tn');
        expect(chips()).toHaveLength(2);
    });

    it('Calculate Cycles recalcula', async () => {
        await boot();
        click('btn-calc');
        expect(document.getElementById('stat').textContent).toBe('CALCULATING...');
        vi.advanceTimersByTime(10);
        expect(document.getElementById('stat').textContent).toContain('1 PAIR(S)');
    });

    it('los sliders actualizan su valor mostrado', async () => {
        await boot();
        const orb = document.getElementById('orb-sl');
        orb.value = '9';
        orb.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.getElementById('orb-v').textContent).toBe('9°');
        const sm = document.getElementById('sm-sl');
        sm.value = '12';
        sm.dispatchEvent(new Event('input', { bubbles: true }));
        expect(document.getElementById('sm-v').textContent).toBe('12pts');
    });
});

describe('resize', () => {
    const setup = async () => {
        const frames = [];
        vi.stubGlobal('requestAnimationFrame', cb => frames.push(cb));
        await boot();
        const draw = vi.spyOn(globalThis.CanvasManager, 'drawChart');
        let width = 700;
        Object.defineProperty(document.getElementById('cwrap'), 'clientWidth', {
            configurable: true, get: () => width
        });
        return {
            frames, draw,
            resize: () => window.dispatchEvent(new Event('resize')),
            flush: () => frames.splice(0).forEach(f => f()),
            setWidth: w => { width = w; }
        };
    };

    it('varios resize seguidos redibujan una sola vez', async () => {
        const { frames, draw, resize, flush } = await setup();
        resize(); resize(); resize();
        expect(frames).toHaveLength(1);
        flush();
        expect(draw).toHaveBeenCalledTimes(1);
    });

    it('si el ancho no cambia (barra de URL del móvil) no redibuja', async () => {
        const { draw, resize, flush } = await setup();
        resize(); flush();
        expect(draw).toHaveBeenCalledTimes(1);
        resize(); flush();
        expect(draw).toHaveBeenCalledTimes(1);
    });

    it('si el ancho cambia, redibuja', async () => {
        const { draw, resize, flush, setWidth } = await setup();
        resize(); flush();
        setWidth(500);
        resize(); flush();
        expect(draw).toHaveBeenCalledTimes(2);
    });
});