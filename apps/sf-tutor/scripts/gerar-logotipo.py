#!/usr/bin/env python3
"""Gera o buguinho feliz com lupa e o logotipo Desbugando (bug + nome), em SVG.

- public/marca/desbugando-bug-feliz.svg: o bug com lupa de public/marca/desbugando-bug.svg (recorte do mascote.svg da
  autora, repositório millena84/desbugando) com os olhos da expressão "feliz" do mesmo arquivo, levados para a escala do
  bug grande (raio 92 contra 42 do feliz pequeno). Nenhum traço é redesenhado: só os olhos neutros dão lugar aos arcos.
- public/marca/logotipo-desbugando-escuro.svg e -claro.svg: o bug feliz ao lado de "Desbugando" em Inter ExtraBold
  (a fonte do título da imagem de prévia), com o texto convertido em curvas. "Des" em magenta #FF4FB8 (fundo escuro,
  como no topo do site) ou #C23F94 (fundo claro, marca-texto do Design System, contraste AA); o resto em claro ou noite.

Uso: python3 scripts/gerar-logotipo.py [caminho da Inter-ExtraBold.otf]
"""
import re
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parent.parent
MARCA = APP / 'public' / 'marca'
FONTE = Path(sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf')

# --- 1. bug feliz -------------------------------------------------------------------------------------------------
# escala do feliz pequeno (centro 650,176, raio 42) para o bug grande (centro 190,262, raio 92)
K = 92 / 42
def para_grande(x: float, y: float) -> tuple[float, float]:
    return 190 + (x - 650) * K, 262 + (y - 176) * K

def arco(x0, y0, xc, yc, x1, y1) -> str:
    a, b, c = para_grande(x0, y0), para_grande(xc, yc), para_grande(x1, y1)
    return (f'<path d="M{a[0]:.1f} {a[1]:.1f} Q{b[0]:.1f} {b[1]:.1f} {c[0]:.1f} {c[1]:.1f}" fill="none" stroke="#4A1D4F" '
            f'stroke-width="{3.3075 * K:.2f}" stroke-linecap="round" stroke-linejoin="round"/>')

OLHOS_FELIZ = arco(629.7, 172.7, 635.0, 163.0, 640.3, 172.7) + arco(659.7, 172.7, 665.0, 163.0, 670.3, 172.7)
OLHOS_NEUTROS = re.compile(
    r'<circle cx="157\.2" cy="245\.2" r="19\.3"[^>]*/>\s*<ellipse cx="157\.2"[^>]*/>\s*<circle cx="153\.8"[^>]*/>\s*'
    r'<circle cx="222\.8" cy="245\.2" r="19\.3"[^>]*/>\s*<ellipse cx="222\.8"[^>]*/>\s*<circle cx="219\.5"[^>]*/>')

base = (MARCA / 'desbugando-bug.svg').read_text(encoding='utf-8')
feliz, n = OLHOS_NEUTROS.subn(OLHOS_FELIZ, base)
if n != 1:
    sys.exit('Olhos neutros não encontrados em desbugando-bug.svg: o desenho mudou?')
feliz = feliz.replace('aria-label="Desbugando: bug fofo com lupa"', 'aria-label="Desbugando: bug fofo feliz com lupa"')
(MARCA / 'desbugando-bug-feliz.svg').write_text(feliz, encoding='utf-8')
VIEWBOX_BUG = re.search(r'viewBox="([^"]+)"', feliz).group(1)
CONTEUDO_BUG = feliz[feliz.index('>') + 1:feliz.rindex('</svg>')]
CONTEUDO_BUG = re.sub(r'<title>.*?</title>', '', CONTEUDO_BUG)

# --- 2. texto em curvas, com o kerning da fonte (harfbuzz) ---------------------------------------------------------
fonte_bytes = FONTE.read_bytes()
tt = TTFont(FONTE)
glifos = tt.getGlyphSet()
upem = tt['head'].unitsPerEm
nome_glifo = tt.getGlyphOrder()

def texto_em_curvas(texto: str, tamanho: float, x0: float, linha_base: float) -> tuple[list[tuple[str, str]], float]:
    """Devolve [(trecho, d)] por caractere e a largura total, em px."""
    face = hb.Face(fonte_bytes)
    font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(texto)
    buf.guess_segment_properties()
    hb.shape(font, buf, {'kern': True, 'liga': True})
    escala = tamanho / upem
    x = x0
    saida = []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        pen = SVGPathPen(glifos)
        glifos[nome_glifo[info.codepoint]].draw(TransformPen(pen, (escala, 0, 0, -escala, x + pos.x_offset * escala, linha_base)))
        saida.append((texto[info.cluster], pen.getCommands()))
        x += pos.x_advance * escala
    return saida, x - x0

# --- 3. logotipo --------------------------------------------------------------------------------------------------
ICONE = 120        # px do quadrado do bug
TAMANHO = 64       # px da fonte
ESPACO = 22        # px entre o bug e o nome
ALTURA_CAIXA_ALTA = tt['OS/2'].sCapHeight / upem * TAMANHO
LINHA_BASE = ICONE / 2 + ALTURA_CAIXA_ALTA / 2

def logotipo(cor_des: str, cor_resto: str, rotulo_fundo: str) -> str:
    letras, largura = texto_em_curvas('Desbugando', TAMANHO, ICONE + ESPACO, LINHA_BASE)
    des = ''.join(d for _, d in letras[:3])
    resto = ''.join(d for _, d in letras[3:])
    total = round(ICONE + ESPACO + largura + 2)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {ICONE}" width="{total}" height="{ICONE}" role="img" '
            f'aria-label="Desbugando">\n<title>Desbugando</title>\n<desc>Logotipo Desbugando para fundo {rotulo_fundo}: o bug fofo feliz com lupa e o nome '
            f'em Inter ExtraBold convertida em curvas.</desc>\n'
            f'<svg x="0" y="0" width="{ICONE}" height="{ICONE}" viewBox="{VIEWBOX_BUG}">{CONTEUDO_BUG}</svg>\n'
            f'<path fill="{cor_des}" d="{des}"/>\n<path fill="{cor_resto}" d="{resto}"/>\n</svg>\n')

(MARCA / 'logotipo-desbugando-escuro.svg').write_text(logotipo('#FF4FB8', '#F5F7FF', 'escuro'), encoding='utf-8')
(MARCA / 'logotipo-desbugando-claro.svg').write_text(logotipo('#C23F94', '#0B0F2A', 'claro'), encoding='utf-8')
print('gerados: desbugando-bug-feliz.svg, logotipo-desbugando-escuro.svg, logotipo-desbugando-claro.svg')
