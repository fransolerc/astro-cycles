import { describe, it, expect, vi, beforeEach } from 'vitest';
import '../js/constants.js';
import '../js/uiManager.js';

describe('UIManager.renderChips', () => {
    const { UIManager, AstroCfg } = globalThis;
    const pairs = [
        { id: 1, p1: 'Jupiter', p2: 'Saturn', type: 'tt', vis: true,  col: '#fff' },
        { id: 2, p1: 'Saturn',  p2: 'Sun',    type: 'tn', vis: false, col: '#aaa' }
    ];
    let onRemove, onToggle;

    beforeEach(() => {
        document.body.innerHTML = '<div id="pairs-bar"></div>';
        onRemove = vi.fn();
        onToggle = vi.fn();
        UIManager.renderChips(pairs, AstroCfg, onRemove, onToggle);
    });

    it('pinta un chip por par, con su estado', () => {
        const chips = document.querySelectorAll('.chip');
        expect(chips).toHaveLength(2);
        expect(chips[0].getAttribute('aria-pressed')).toBe('true');
        expect(chips[1].getAttribute('aria-pressed')).toBe('false');
        expect(chips[1].classList.contains('off')).toBe(true);
        expect(chips[1].classList.contains('natal-chip')).toBe(true);
    });

    it('un click en el chip alterna el par', () => {
        document.querySelectorAll('.chip')[0].click();
        expect(onToggle).toHaveBeenCalledWith(1);
        expect(onRemove).not.toHaveBeenCalled();
    });

    it('la ✕ quita el par y no lo alterna', () => {
        document.querySelectorAll('.chip')[1].querySelector('.rx').click();
        expect(onRemove).toHaveBeenCalledWith(2);
        expect(onToggle).not.toHaveBeenCalled();
    });
});

describe('UIManager.renderAspBar', () => {
    const { UIManager, AstroCfg } = globalThis;
    const aspEn = () => Object.fromEntries(AstroCfg.ASPECTS.map(a => [a.angle, a.en]));
    let onToggle, onScoreChange;

    const buttons = () => [...document.querySelectorAll('.at')];
    const square = () => buttons().find(b => b.textContent.includes('90°'));

    beforeEach(() => {
        document.body.innerHTML = '<div id="asp-bar"></div>';
        onToggle = vi.fn();
        onScoreChange = vi.fn();
        UIManager.renderAspBar(aspEn(), AstroCfg, onToggle, onScoreChange);
    });

    it('las etiquetas accesibles están en inglés, sin abreviaturas', () => {
        expect(buttons().map(b => b.getAttribute('aria-label'))).toEqual([
            'Toggle Conjunction aspect',
            'Toggle Semisextile aspect',
            'Toggle Semisquare aspect',
            'Toggle Sextile aspect',
            'Toggle Square aspect',
            'Toggle Trine aspect',
            'Toggle Quincunx aspect',
            'Toggle Opposition aspect'
        ]);
    });

    it('un click en el aspecto lo alterna', () => {
        square().click();
        expect(onToggle).toHaveBeenCalledWith(90);
    });

    it('un click en el score abre el input y no alterna el aspecto', () => {
        square().querySelector('.at-score-val').click();
        expect(document.querySelector('.at-score-input')).not.toBeNull();
        expect(onToggle).not.toHaveBeenCalled();
    });

    describe('edición del score', () => {
        const open = () => {
            square().querySelector('.at-score-val').click();
            return document.querySelector('.at-score-input');
        };
        const key = (inp, k) => inp.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
        const blur = inp => inp.dispatchEvent(new Event('blur'));

        it('empieza con el score actual', () => {
            expect(open().value).toBe('-1');
        });

        it('Enter confirma una sola vez, aunque luego llegue un blur', () => {
            const inp = open();
            inp.value = '2';
            key(inp, 'Enter');
            blur(inp); // p. ej. al quitar el input del DOM en el re-render
            expect(onScoreChange).toHaveBeenCalledTimes(1);
            expect(onScoreChange).toHaveBeenCalledWith(expect.objectContaining({ angle: 90 }), 2);
        });

        it('perder el foco confirma', () => {
            const inp = open();
            inp.value = '1.5';
            blur(inp);
            expect(onScoreChange).toHaveBeenCalledWith(expect.objectContaining({ angle: 90 }), 1.5);
        });

        it('Escape cancela y vuelve a pintar la barra', () => {
            const inp = open();
            inp.value = '2';
            key(inp, 'Escape');
            expect(document.querySelector('.at-score-input')).toBeNull();
            expect(onScoreChange).not.toHaveBeenCalled();
        });

        it('Escape no confirma aunque el navegador dispare blur al quitar el input', () => {
            const inp = open();
            inp.value = '2';
            key(inp, 'Escape');
            blur(inp); // Chrome dispara blur al eliminar un elemento enfocado
            expect(onScoreChange).not.toHaveBeenCalled();
        });

        it('limita el valor a ±3', () => {
            let inp = open();
            inp.value = '9';
            blur(inp);
            expect(onScoreChange).toHaveBeenLastCalledWith(expect.objectContaining({ angle: 90 }), 3);

            UIManager.renderAspBar(aspEn(), AstroCfg, onToggle, onScoreChange);
            inp = open();
            inp.value = '-9';
            blur(inp);
            expect(onScoreChange).toHaveBeenLastCalledWith(expect.objectContaining({ angle: 90 }), -3);
        });

        it('un valor vacío conserva el score', () => {
            const inp = open();
            inp.value = '';
            blur(inp);
            expect(onScoreChange).toHaveBeenCalledWith(expect.objectContaining({ angle: 90 }), -1);
        });
    });
});