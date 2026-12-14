// #19: varredura automática de acessibilidade com axe-core (WCAG 2.0, 2.1 e 2.2 nível AA) nos estados principais,
// em desktop e em 360px. Falha em qualquer violação; a lista mostra regra, gravidade e elementos.
// O mapa é desenhado em canvas, que o axe não lê; a alternativa textual é o modo Lista, coberto aqui.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { abrir, painel, secao, titulo } from './ajuda';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function varrer(page: Page, contexto?: string) {
  let b = new AxeBuilder({ page }).withTags(TAGS);
  if (contexto) b = b.include(contexto);
  const r = await b.analyze();
  const resumo = r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
  expect(resumo, 'violações de acessibilidade').toEqual([]);
}

const FICHAS: [string, string][] = [
  ['início', ''],
  ['funcionalidade', '?n=func:permission-sets'],
  ['metadata type', '?n=mdt:Flow'],
  ['objeto', '?n=obj:User'],
  ['tema', '?n=sub:vendas'],
  ['nuvem', '?n=nuv:mulesoft'],
];

for (const [nome, q] of FICHAS) {
  test(`sem violações AA: ${nome}`, async ({ page }) => {
    await abrir(page, q);
    await varrer(page);
  });
}

test('sem violações AA: busca aberta', async ({ page }) => {
  await abrir(page, '');
  await page.locator('#busca').fill('PermissionSet');
  await expect(page.locator('#resultados [role=option]').first()).toBeVisible();
  await varrer(page);
});

test('sem violações AA: modo lista', async ({ page }) => {
  await abrir(page, '');
  await page.locator('[data-modo=lista]').click();
  await varrer(page);
});

// Nas janelas, a varredura fica restrita ao diálogo: o fundo escurecido atrás dele impede o axe de medir o contraste da página.
const JANELAS: [string, string, (p: Page) => Promise<void>][] = [
  ['janela de campos', '?n=obj:User', async (p) => { await p.getByRole('button', { name: /^Ver \d+ campos em tabela/ }).first().click(); }],
  ['Método', '', async (p) => { await p.locator('#btn-metodo').click(); }],
  ['Legenda', '', async (p) => { await p.locator('#btn-legenda').click(); }],
  ['Filtros', '', async (p) => { await p.locator('#btn-filtros').click(); }],
];

for (const [nome, q, abrirJanela] of JANELAS) {
  test(`sem violações AA: ${nome}`, async ({ page }) => {
    await abrir(page, q);
    await abrirJanela(page);
    await expect(page.locator('dialog[open]').first()).toBeVisible();
    await varrer(page, 'dialog[open]');
  });
}

test('sem violações AA: janela Reportar erro', async ({ page }) => {
  await abrir(page, '?n=mdt:Flow');
  await page.locator('#conteudo-painel').getByRole('button', { name: 'Reportar erro' }).first().click();
  await expect(page.locator('#dialogo-reporte')).toBeVisible();
  await varrer(page, '#dialogo-reporte');
});

// Ordem de títulos: cada título só pode descer um nível por vez (h2 → h3 → h4), nunca pular de h2 para h4.
// O axe não cobre isso nas regras WCAG; a leitura por títulos do leitor de tela depende disso.
for (const [nome, q] of FICHAS) {
  test(`títulos sem pular nível: ${nome}`, async ({ page }) => {
    await abrir(page, q);
    const niveis = await page.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter((el) => !el.closest('dialog:not([open])'))
      .map((el) => Number(el.tagName[1])));
    for (let i = 1; i < niveis.length; i++) {
      expect(niveis[i], `título ${i + 1} (h${niveis[i]}) depois de h${niveis[i - 1]}`).toBeLessThanOrEqual(niveis[i - 1] + 1);
    }
    expect(await page.evaluate(() => [...document.querySelectorAll('#conteudo-painel h4')].filter((el) => !el.closest('.camada')).length), 'h4 fora de um bloco h3').toBe(0);
  });
}

// Marcadores didáticos ("explicação do projeto") são só o rótulo, sem o separador "·", que o leitor lê como "ponto".
test('marcador didático sem separador: funcionalidade', async ({ page }) => {
  await abrir(page, '?n=func:permission-sets');
  const marcas = page.locator('#conteudo-painel .marca-didatica');
  expect(await marcas.count()).toBeGreaterThan(0);
  for (const t of await marcas.allTextContents()) expect(t.trim()).not.toMatch(/^·/);
});

// Botão "Copiar" com borda em --borda-forte: 3:1 contra o fundo, como qualquer controle (WCAG 1.4.11).
test('botão Copiar tem contorno com contraste 3:1', async ({ page }) => {
  await abrir(page, '?n=mdt:Flow');
  const botao = page.locator('#conteudo-painel .btn-copiar').first();
  await expect(botao).toBeVisible();
  const cor = await botao.evaluate((el) => {
    const borda = getComputedStyle(el).borderTopColor;
    const fundo = getComputedStyle(el).backgroundColor;
    const lum = (c: string) => {
      const [r, g, b] = (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
        const x = Number(v) / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [a, b2] = [lum(borda), lum(fundo)].sort((x, y) => y - x);
    return (a + 0.05) / (b2 + 0.05);
  });
  expect(cor).toBeGreaterThanOrEqual(3);
});

// Busca: o leitor de tela ouve quantos resultados apareceram (roteiro, passo 2), depois de uma pausa na digitação.
test('busca anuncia quantos resultados apareceram', async ({ page }) => {
  await abrir(page);
  await page.locator('#busca').fill('PermissionSet');
  await expect(page.locator('#anuncio')).toHaveText(/^\d+ resultados?\./, { timeout: 5_000 });
});

// Nomes iguais (o metadata type PermissionSet e o objeto PermissionSet) levam o tipo no nome acessível (roteiro, passo 4).
test('links com o mesmo nome têm o tipo no nome acessível', async ({ page }) => {
  await abrir(page, '?n=func:permission-sets');
  const rep = await secao(page, /Representações técnicas/);
  const botoes = rep.getByRole('button', { name: /^PermissionSet, / });
  expect(await botoes.count()).toBeGreaterThanOrEqual(2);
  const nomes = await botoes.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  expect(new Set(nomes).size, `nomes: ${nomes.join(' | ')}`).toBe(nomes.length);
});

// Navegar pelo caminho do topo refaz o painel: o foco vai para o título novo, não para o início da página (passos 6 e 7).
test('caminho do topo deixa o foco no título do painel', async ({ page }) => {
  await abrir(page, '?n=func:permission-sets');
  const anterior = painel(page).locator('nav.migalhas button').last();
  const rotulo = (await anterior.textContent())?.trim() ?? '';
  await anterior.focus();
  await page.keyboard.press('Enter');
  await expect(titulo(page)).toHaveText(rotulo);
  await expect(titulo(page)).toBeFocused();
});

