// Concordância do que o leitor de tela anuncia ao selecionar um nó ("Funcionalidade selecionada", "Tema selecionado").
import { describe, expect, it } from 'vitest';
import { concordar } from '../../src/rotulos';

describe('concordar', () => {
  it('usa o feminino nos tipos de nome feminino', () => {
    expect(concordar('funcionalidade', 'selecionado')).toBe('selecionada');
    expect(concordar('propriedade_xml', 'selecionado')).toBe('selecionada');
    expect(concordar('estrutura_auxiliar', 'selecionado')).toBe('selecionada');
    expect(concordar('nuvem', 'selecionado')).toBe('selecionada');
  });
  it('mantém o masculino nos demais', () => {
    expect(concordar('classificacao', 'selecionado')).toBe('selecionado');
    expect(concordar('metadata_type', 'selecionado')).toBe('selecionado');
    expect(concordar('objeto_api', 'selecionado')).toBe('selecionado');
    expect(concordar('campo_api', 'selecionado')).toBe('selecionado');
  });
  it('usa o plural em "Mais itens"', () => {
    expect(concordar('pagina', 'selecionado')).toBe('selecionados');
  });
});
