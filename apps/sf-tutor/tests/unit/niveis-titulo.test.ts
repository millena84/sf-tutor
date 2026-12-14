// Ordem de títulos do painel: h4 fora de um bloco .camada sobe para h3 (sem pular de h2 para h4).
import { describe, expect, it } from 'vitest';
import { h } from '../../src/ui/dom';
import { ajustarNiveisDeTitulo } from '../../src/ui/partes';

describe('ajustarNiveisDeTitulo', () => {
  it('sobe h4 solto para h3 e mantém o texto e a classe', () => {
    const raiz = h('div', null, h('div', { class: 'campo-txt' }, h('h4', { class: 'x' }, 'O que é')));
    ajustarNiveisDeTitulo(raiz);
    const t = raiz.querySelector('h3.x');
    expect(t?.textContent).toBe('O que é');
    expect(raiz.querySelector('h4')).toBeNull();
  });
  it('mantém h4 dentro de um bloco .camada, que já tem h3', () => {
    const raiz = h('div', null, h('div', { class: 'camada' }, h('h3', null, 'Para quem está começando'), h('h4', null, 'Como as partes se ligam')));
    ajustarNiveisDeTitulo(raiz);
    expect(raiz.querySelector('h4')?.textContent).toBe('Como as partes se ligam');
    expect(raiz.querySelectorAll('h3')).toHaveLength(1);
  });
  it('preserva elementos internos do título (marcador didático)', () => {
    const raiz = h('div', null, h('h4', null, 'Resumo', h('span', { class: 'marca-didatica' }, 'explicação do projeto')));
    ajustarNiveisDeTitulo(raiz);
    expect(raiz.querySelector('h3 .marca-didatica')?.textContent).toBe('explicação do projeto');
  });
});
