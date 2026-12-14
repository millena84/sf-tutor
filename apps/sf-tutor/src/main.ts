import './estilos.css';
import { carregarBase, Entidades, ErroCarga } from './data/carregador';
import type { DadosBase } from './data/tipos';
import { Indice, chaveDe, caminhoDe, montarCena, recolher, revelarCaminho, SEP, TIPOS_FOLHA, TIPOS_FORA_DO_MAPA, type EstadoExpansao, type Visao, type Cena } from './model/adaptador';
import { IndiceBusca } from './model/busca';
import { filtrosAtivos, filtrosVazios, motivoOculto } from './model/filtros';
import { Cores, misturar } from './cores';
import { Mapa, type ArestaClicada, type NoVisual } from './graph/mapa';
import { iconeSvg, siglaFuncionalidade } from './graph/icones';
import { conteudoTabela, renderizarAresta, renderizarNo, renderizarRelacaoPorId, type CtxPainel } from './ui/painel';
import { renderizarLista } from './ui/lista';
import { conteudoFiltros, conteudoLegenda, conteudoMetodo, ligarBusca } from './ui/extras';
import { abrirReporte } from './ui/reporte';
import { iniciarTour, mostrarBoasVindas, tourVisto, type GanchosTour } from './ui/tour';
import { anunciar, h, limpar } from './ui/dom';
import { lerURL, montarURL, type EstadoURL } from './rotas';
import { ICONE_TIPO, NOME_TIPO, RECORTE, concordar, rotuloEstado } from './rotulos';

type Selecao = { tipo: 'no'; caminho: string[] } | { tipo: 'aresta'; a: ArestaClicada } | { tipo: 'rel'; relId: string } | null;

const novoExp = (): EstadoExpansao => ({ expandidos: new Set(['salesforce']), paginas: new Map(), fixados: new Set() });
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

async function iniciar(): Promise<void> {
  const url = lerURL();
  let dados: DadosBase;
  try {
    dados = await carregarBase();
  } catch (e) {
    mostrarErro(e);
    return;
  }
  const ind = new Indice(dados);
  const indBusca = new IndiceBusca(dados.busca);
  const entidades = new Entidades();
  const sf = (await entidades.obter('salesforce').catch(() => null)) as Record<string, unknown> | null;
  const ordemCls = (sf?.classificacoes as string[] | undefined) ?? [...ind.nos.values()].filter((n) => n.tipo === 'classificacao').map((n) => n.id);
  const ordemNuv = (sf?.nuvens as string[] | undefined) ?? [...ind.nos.values()].filter((n) => n.tipo === 'nuvem').map((n) => n.id);
  const cores = new Cores(ordemCls, ordemNuv);
  const reduzir = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const st = {
    visao: url.visao as Visao,
    modo: url.modo,
    exp: { funcionalidade: novoExp(), nuvem: novoExp() } as Record<Visao, EstadoExpansao>,
    sel: null as Selecao,
    filtros: filtrosVazios(),
    reduzir,
    cena: null as Cena | null,
    sintetico: url.sintetico || dados.build.sintetico === true,
    /** tabela de campos ou propriedades aberta na janela */
    tabela: null as { dono: string; foco?: string } | null,
  };
  const exp = () => st.exp[st.visao];

  const rotulo = (id: string): string => {
    const n = ind.no(id);
    if (!n) return id;
    return n.rotulo;
  };
  const oculto = (id: string) => (filtrosAtivos(st.filtros) ? motivoOculto(ind, id, st.filtros, rotulo) : null);

  // ------------------------------------------------------------ cabeçalho e estrutura
  if (st.sintetico) $('faixa-sintetica').hidden = false;
  const vb = dados.manifesto.versao_base as Record<string, string>;
  const dataBr = (iso?: string): string => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '?');
  $('versao').textContent = `Dados: documentação ${vb.release ?? '?'} (API ${vb.api_version ?? '?'}), verificada até ${dataBr(vb.ultima_verificacao)}` +
    ` · contrato ${dados.manifesto.contrato.versao}${dados.build.commit ? ` · insumos ${dados.build.commit}` : ''}`;

  const painel = $('conteudo-painel');
  const aside = $('painel');
  const containerMapa = $('mapa');
  const containerLista = $('lista');

  const mapa = new Mapa(containerMapa, {
    selecionarNo: (chave) => selecionarCaminho(caminhoDe(chave)),
    selecionarAresta: (a) => selecionarAresta(a),
    alternarNo: (chave) => alternar(caminhoDe(chave)),
    paginar: (chave) => paginar(chave),
    limparSelecao: () => { mapa.destacar(null); },
  }, { reduzirMovimento: st.reduzir });

  // ------------------------------------------------------------ cores e ícones por ocorrência
  const corDe = (cam: string[], tipo: string): string => {
    if (tipo === 'salesforce') return '#e0f2fe';
    const base = st.visao === 'funcionalidade' ? cores.classificacao(cam[1]) : cores.nuvem(cam[1]);
    switch (tipo) {
      case 'nuvem':
      case 'classificacao': return base;
      case 'subclassificacao': {
        const pai = ind.no(cam[cam.length - 2]);
        const irmaos = ind.filhos(st.visao, cam.slice(0, -1)).map((f) => f.id);
        return st.visao === 'funcionalidade' || pai?.tipo === 'classificacao' ? cores.tom(base, Math.max(0, irmaos.indexOf(cam[cam.length - 1]))) : base;
      }
      case 'funcionalidade': return misturar(base, '#000000', 0.08);
      case 'metadata_type':
      case 'objeto_api':
      case 'objeto_api_juncao': return misturar(base, '#ffffff', 0.55);
      case 'estrutura_auxiliar': return misturar(base, '#ffffff', 0.68);
      default: return misturar(base, '#ffffff', 0.8);
    }
  };
  // ícones do centro e das nuvens (config/marcas.json): pré-carregados; só substituem o ícone padrão quando a imagem carregou
  const logos = new Map<string, 'carregando' | 'ok' | 'falhou'>();
  const iconeDe = (id: string, tipo: string, cor: string): string => {
    const n = ind.no(id)!;
    if (tipo === 'salesforce') return iconeSvg('Salesforce', cor, { placeholder: true });
    if (tipo === 'nuvem' || tipo === 'classificacao' || tipo === 'subclassificacao') return iconeSvg(n.sigla ?? n.rotulo.slice(0, 3), cor);
    if (tipo === 'funcionalidade') return iconeSvg(siglaFuncionalidade(n.rotulo), cor);
    return iconeSvg(ICONE_TIPO[tipo as keyof typeof ICONE_TIPO] || '•', cor);
  };

  // ------------------------------------------------------------ atualização da cena
  let ocultosNaCena = 0;
  function atualizar(): void {
    const cena = montarCena(ind, st.visao, exp());
    st.cena = cena;
    const vis = new Map<string, NoVisual>();
    ocultosNaCena = 0;
    for (const o of cena.ocorrencias) {
      const n = ind.no(o.id)!;
      const cor = corDe(o.caminho, n.tipo);
      const oc = oculto(o.id);
      if (oc) ocultosNaCena++;
      vis.set(o.chave, {
        chave: o.chave, rotulo: n.tipo === 'salesforce' ? 'Salesforce' : n.rotulo, tipo: n.tipo, icone: iconeDe(o.id, n.tipo, cor), cor,
        oculto: !!oc, totalFilhos: o.totalFilhos, expandido: exp().expandidos.has(o.chave), acessivel: `${NOME_TIPO[n.tipo]}: ${n.rotulo}`,
        logoUrl: n.logo && logos.get(o.id) === 'ok' ? n.logo.url : undefined,
      });
    }
    const pags = new Map(cena.paginacoes.map((p) => [p.chave, `+${p.restantes} mais`]));
    if (st.modo === 'mapa') { mapa.usarVisao(st.visao); mapa.desenhar(cena, vis, pags); }
    else renderizarLista(containerLista, cena, ctxLista, st.sel?.tipo === 'no' ? chaveDe(st.sel.caminho) : null);
    destacarSelecao();
    $('status').textContent = `${cena.ocorrencias.length} itens visíveis de ${ind.nos.size} no catálogo${ocultosNaCena ? ` · ${ocultosNaCena} esmaecidos por filtros` : ''}`;
    $('btn-filtros').textContent = filtrosAtivos(st.filtros) ? `Filtros (${filtrosAtivos(st.filtros)})` : 'Filtros';
  }

  function destacarSelecao(): void {
    if (st.modo !== 'mapa') return;
    if (st.sel?.tipo === 'no') mapa.destacar(chaveDe(st.sel.caminho));
    else if (st.sel?.tipo === 'aresta') mapa.destacar(null, st.sel.a.id);
    else mapa.destacar(null);
  }

  // ------------------------------------------------------------ navegação
  function estadoURLAtual(): EstadoURL {
    const s = st.sel;
    return {
      visao: st.visao, modo: st.modo, sintetico: url.sintetico,
      id: s?.tipo === 'no' ? s.caminho[s.caminho.length - 1] : undefined,
      caminho: s?.tipo === 'no' ? s.caminho : undefined,
      rel: s?.tipo === 'rel' ? s.relId : s?.tipo === 'aresta' ? s.a.relId : undefined,
      tabela: st.tabela?.dono, foco: st.tabela?.foco,
    };
  }
  function gravarURL(push: boolean): void {
    const u = montarURL(estadoURLAtual());
    if (u === location.search || (u === '?' && !location.search)) return;
    if (push) history.pushState(null, '', u);
    else history.replaceState(null, '', u);
  }

  function selecionarCaminho(caminho: string[], o: { push?: boolean; focar?: boolean; gaveta?: boolean } = {}): void {
    const { push = true, focar = true, gaveta = true } = o;
    revelarCaminho(ind, st.visao, exp(), caminho);
    st.sel = { tipo: 'no', caminho };
    atualizar();
    if (gaveta) abrirPainel();
    void renderizarNo(ctxPainel, painel, caminho);
    if (focar && st.modo === 'mapa') mapa.focar(chaveDe(caminho));
    gravarURL(push);
    const n = ind.no(caminho[caminho.length - 1]);
    if (n) anunciar(`${NOME_TIPO[n.tipo]} ${concordar(n.tipo, 'selecionado')}: ${n.rotulo}`);
  }

  function fecharTabela(): void {
    const d = $<HTMLDialogElement>('dialogo');
    if (st.tabela && d.open) d.close();
    st.tabela = null;
  }

  /** Abre a tabela de campos ou propriedades de um dono (metadata type, estrutura auxiliar ou objeto). */
  async function abrirTabela(dono: string, foco?: string): Promise<void> {
    const n = ind.no(dono);
    if (!n) return;
    const d = $<HTMLDialogElement>('dialogo');
    const corpo = $('dialogo-corpo');
    try {
      const e = await entidades.obter(dono);
      limpar(corpo);
      const ehObjeto = Array.isArray((e as Record<string, unknown>).campos);
      $('dialogo-titulo').textContent = `${ehObjeto ? 'Campos' : 'Propriedades'} de ${n.rotulo} (${NOME_TIPO[n.tipo]})`;
      const t = conteudoTabela(ctxPainel, e, foco);
      corpo.append(t.el);
      d.classList.add('largo');
      st.tabela = { dono, foco };
      if (!d.open) d.showModal();
      d.scrollTop = 0;
      t.focar();
      gravarURL(false);
      anunciar(`Tabela aberta: ${$('dialogo-titulo').textContent}`);
    } catch (err) {
      anunciar(`Não foi possível abrir a tabela de ${n.rotulo}: ${String((err as Error)?.message ?? err)}`);
    }
  }

  function abrirId(id: string, contexto?: readonly string[], o: { push?: boolean } = {}): void {
    const alvo = ind.no(id);
    if (alvo && TIPOS_FORA_DO_MAPA.has(alvo.tipo)) {
      // campo, propriedade ou estrutura: seleciona o nó do mapa que os contém e abre a tabela nele
      const ancoras = ind.ancoras(id);
      if (!ancoras.length) { anunciar('Item sem caminho no mapa.'); return; }
      const atual = st.sel?.tipo === 'no' ? st.sel.caminho[st.sel.caminho.length - 1] : null;
      st.tabela = null;
      if (!atual || !ancoras.includes(atual)) abrirId(ancoras[0], contexto, o);
      void abrirTabela(alvo.tipo === 'estrutura_auxiliar' ? id : alvo.pai!, alvo.tipo === 'estrutura_auxiliar' ? undefined : id);
      return;
    }
    fecharTabela();
    const ctx = contexto ?? (st.sel?.tipo === 'no' ? st.sel.caminho : undefined);
    let cam = ind.caminhoPreferido(id, st.visao, ctx);
    if (!cam) {
      const outra: Visao = st.visao === 'funcionalidade' ? 'nuvem' : 'funcionalidade';
      const alt = ind.caminhoPreferido(id, outra);
      if (alt) {
        trocarVisao(outra, false);
        anunciar(`Este item só aparece na visão por ${outra === 'nuvem' ? 'nuvem' : 'funcionalidade'}; a visão foi trocada.`);
        cam = alt;
      }
    }
    if (!cam) {
      anunciar('Item sem caminho no mapa.');
      return;
    }
    selecionarCaminho(cam, o);
  }

  function selecionarAresta(a: ArestaClicada): void {
    st.sel = { tipo: 'aresta', a };
    destacarSelecao();
    abrirPainel();
    void renderizarAresta(ctxPainel, painel, a);
    gravarURL(true);
  }

  function alternar(caminho: readonly string[]): void {
    const chave = chaveDe(caminho);
    const e = exp();
    if (e.expandidos.has(chave)) {
      recolher(e, chave);
      // não perde a seleção: se estava dentro do ramo recolhido, passa para o nó recolhido
      if (st.sel?.tipo === 'no' && chaveDe(st.sel.caminho).startsWith(chave + SEP)) st.sel = { tipo: 'no', caminho: [...caminho] };
    } else {
      e.expandidos.add(chave);
    }
    atualizar();
    if (st.sel?.tipo === 'no') void renderizarNo(ctxPainel, painel, st.sel.caminho);
    const n = ind.no(caminho[caminho.length - 1]);
    if (n) anunciar(`${n.rotulo} ${e.expandidos.has(chave) ? 'expandido' : 'recolhido'}`);
  }

  function paginar(chaveMais: string): void {
    const pai = chaveMais.replace(new RegExp(`${SEP}#mais$`), '');
    exp().paginas.set(pai, (exp().paginas.get(pai) ?? 1) + 1);
    atualizar();
  }

  function trocarVisao(v: Visao, manterSelecao = true): void {
    if (st.visao === v) return;
    const idSel = st.sel?.tipo === 'no' ? st.sel.caminho[st.sel.caminho.length - 1] : null;
    st.visao = v;
    marcarSegmentos();
    atualizar();
    if (manterSelecao && idSel) {
      const cam = ind.caminhoPreferido(idSel, v);
      if (cam) selecionarCaminho(cam);
      else { st.sel = null; selecionarCaminho(['salesforce']); anunciar('O item selecionado não existe nesta visão; mostrando o centro.'); }
    }
    mapa.enquadrar();
  }

  function trocarModo(m: 'mapa' | 'lista'): void {
    st.modo = m;
    containerMapa.hidden = m !== 'mapa';
    for (const b of document.querySelectorAll<HTMLElement>('.so-mapa')) b.hidden = m !== 'mapa';
    containerLista.hidden = m !== 'lista';
    marcarSegmentos();
    atualizar();
    if (m === 'mapa') { mapa.redimensionar(); if (st.sel?.tipo === 'no') mapa.focar(chaveDe(st.sel.caminho)); }
    gravarURL(false);
  }

  function marcarSegmentos(): void {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-visao]')) b.setAttribute('aria-pressed', String(b.dataset.visao === st.visao));
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-modo]')) b.setAttribute('aria-pressed', String(b.dataset.modo === st.modo));
  }

  // ------------------------------------------------------------ painel (no celular: gaveta com meia altura e altura cheia)
  // Meia altura deixa o mapa visível acima (o foco centraliza o nó nessa área); altura cheia é a ficha completa.
  const ALTURA_MEIO = 0.42; // igual a --altura-meio no CSS
  const celular = () => matchMedia('(max-width: 760px)').matches;
  const puxador = $<HTMLButtonElement>('puxador');
  type EstadoGaveta = 'fechado' | 'meio' | 'cheio';
  const estadoGaveta = (): EstadoGaveta => (aside.dataset.estado as EstadoGaveta | undefined) ?? 'fechado';
  function definirGaveta(e: EstadoGaveta): void {
    aside.dataset.estado = e;
    aside.classList.toggle('aberto', e !== 'fechado');
    puxador.setAttribute('aria-expanded', String(e === 'cheio'));
    puxador.setAttribute('aria-label', e === 'cheio' ? 'Reduzir a ficha e ver o mapa' : 'Ver ficha completa');
    // parte do mapa coberta pela gaveta: do topo da gaveta até o fim do contêiner do mapa
    const r = containerMapa.getBoundingClientRect();
    mapa.definirMargemInferior(celular() && e === 'meio' ? r.bottom - window.innerHeight * (1 - ALTURA_MEIO) : 0);
  }
  function abrirPainel(): void {
    if (!celular()) { definirGaveta('cheio'); return; }
    if (estadoGaveta() !== 'cheio') definirGaveta('meio');
  }
  function fecharPainel(): void {
    definirGaveta('fechado');
    (st.modo === 'mapa' ? containerMapa : (containerLista.querySelector('[tabindex="0"]') as HTMLElement) ?? containerLista).focus();
  }
  function refocar(): void {
    if (st.modo === 'mapa' && st.sel?.tipo === 'no') mapa.focar(chaveDe(st.sel.caminho));
  }
  $('fechar-painel').addEventListener('click', fecharPainel);
  puxador.addEventListener('click', () => {
    if (estadoGaveta() === 'cheio') { definirGaveta('meio'); refocar(); } else definirGaveta('cheio');
  });
  // arrastar a barra da gaveta: para cima abre a ficha completa; para baixo reduz ou fecha
  let arrasteY: number | null = null;
  const barra = $('barra-gaveta');
  barra.addEventListener('pointerdown', (ev) => { arrasteY = ev.clientY; });
  barra.addEventListener('pointerup', (ev) => {
    if (arrasteY === null) return;
    const dy = ev.clientY - arrasteY;
    arrasteY = null;
    if (Math.abs(dy) < 30) return;
    ev.preventDefault();
    if (dy < 0) definirGaveta('cheio');
    else if (estadoGaveta() === 'cheio') { definirGaveta('meio'); refocar(); } else fecharPainel();
  });
  barra.addEventListener('pointercancel', () => { arrasteY = null; });

  /**
   * Navegação disparada de dentro do painel (relação, caminho no topo, links da ficha): o painel é refeito e o botão
   * clicado some, então o foco cairia no início da página. Se isso acontecer, o foco vai para o título novo do painel.
   * Se a ação abriu uma janela (tabela) ou o foco já está em outro lugar, nada muda.
   */
  function focarTituloSePerdido(acao: () => void | Promise<void>): void {
    const depois = () => {
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body && ativo.isConnected) return;
      document.getElementById('titulo-painel')?.focus();
    };
    const r = acao();
    if (r instanceof Promise) void r.then(depois, depois);
    else depois();
  }

  const ctxPainel: CtxPainel = {
    ind, entidades, fontes: dados.fontes, manifesto: dados.manifesto, build: dados.build, cobertura: dados.cobertura,
    visao: () => st.visao,
    rotulo,
    abrir: (id, contexto) => focarTituloSePerdido(() => abrirId(id, contexto)),
    abrirCaminho: (c) => focarTituloSePerdido(() => selecionarCaminho([...c])),
    abrirTabela: (dono, foco) => { void abrirTabela(dono, foco); },
    alternar: (c) => alternar(c),
    expandido: (c) => exp().expandidos.has(chaveDe(c)),
    focarNoMapa: (c) => {
      if (document.body.classList.contains('modo-leitura')) alternarLeitura(false);
      if (st.modo !== 'mapa') trocarModo('mapa');
      if (celular()) definirGaveta('meio');
      revelarCaminho(ind, st.visao, exp(), c); atualizar(); mapa.focar(chaveDe(c));
    },
    link: (id, c) => montarURL({ visao: st.visao, modo: 'mapa', id, caminho: c ? [...c] : undefined, sintetico: url.sintetico }),
    abrirMetodo: () => abrirDialogo('metodo'),
    abrirRelacao: (relId) => focarTituloSePerdido(async () => { st.sel = { tipo: 'rel', relId }; abrirPainel(); gravarURL(true); await renderizarRelacaoPorId(ctxPainel, painel, relId); }),
    motivoOculto: oculto,
    reportar: (id, c, item) => {
      const no = ind.no(id);
      const rel = item
        ? montarURL({ visao: st.visao, modo: st.modo, id, tabela: id, foco: item.id, sintetico: url.sintetico })
        : montarURL({ visao: st.visao, modo: 'mapa', id, caminho: c ? [...c] : undefined, sintetico: url.sintetico });
      const status = item?.estado ? rotuloEstado(item.estado)
        : no?.recorte ? `Recorte do tema: ${RECORTE[no.recorte].rotulo}` : no?.estado ? rotuloEstado(no.estado) : undefined;
      abrirReporte({
        id, rotulo: rotulo(id), tipo: no ? NOME_TIPO[no.tipo] : 'item', item: item ? { id: item.id, nome: item.nome } : undefined, status,
        link: new URL(rel, location.href).toString(),
        versao: $('versao').textContent ?? '',
      });
    },
  };

  const ctxLista = {
    rotulo,
    tipo: (id: string) => (ind.no(id)?.tipo ?? 'funcionalidade') as keyof typeof NOME_TIPO,
    oculto,
    expandido: (chave: string) => exp().expandidos.has(chave),
    selecionar: (chave: string) => selecionarCaminho(caminhoDe(chave), { focar: false }),
    alternar: (chave: string) => alternar(caminhoDe(chave)),
    paginar,
  };

  // ------------------------------------------------------------ diálogos: método, legenda, filtros
  function abrirDialogo(qual: 'metodo' | 'legenda' | 'filtros'): void {
    const d = $<HTMLDialogElement>('dialogo');
    const corpo = $('dialogo-corpo');
    limpar(corpo);
    $('dialogo-titulo').textContent = { metodo: 'Método', legenda: 'Legenda', filtros: 'Filtros' }[qual];
    if (qual === 'metodo') corpo.append(
      h('p', null, h('button', { type: 'button', class: 'btn', id: 'btn-tour-metodo', on: { click: () => { d.close(); iniciarTour(ganchosTour); } } }, 'Fazer o tour guiado')),
      conteudoMetodo(dados, sf));
    if (qual === 'legenda') corpo.append(conteudoLegenda(cores, st.visao, rotulo));
    if (qual === 'filtros') {
      const render = () => { atualizar(); limpar(corpo); corpo.append(conteudoFiltros(ind, st.filtros, rotulo, render, ocultosNaCena)); };
      corpo.append(conteudoFiltros(ind, st.filtros, rotulo, render, ocultosNaCena));
    }
    d.showModal();
  }
  $('fechar-dialogo').addEventListener('click', () => $<HTMLDialogElement>('dialogo').close());
  // ao fechar (botão, Esc ou navegação), a janela volta ao tamanho normal e a tabela sai da URL
  $<HTMLDialogElement>('dialogo').addEventListener('close', () => {
    $('dialogo').classList.remove('largo');
    if (st.tabela) { st.tabela = null; gravarURL(false); }
  });
  $('btn-metodo').addEventListener('click', () => abrirDialogo('metodo'));
  $('btn-legenda').addEventListener('click', () => abrirDialogo('legenda'));
  $('btn-filtros').addEventListener('click', () => abrirDialogo('filtros'));

  // ------------------------------------------------------------ ferramentas do mapa e teclado
  $('btn-zoom-mais').addEventListener('click', () => mapa.zoom(1.25));
  $('btn-zoom-menos').addEventListener('click', () => mapa.zoom(0.8));
  $('btn-enquadrar').addEventListener('click', () => mapa.enquadrar());
  $('btn-reorganizar').addEventListener('click', () => { mapa.reorganizar(); anunciar('Mapa reorganizado: posições arrastadas desfeitas nesta visão.'); });
  $('btn-centro').addEventListener('click', () => selecionarCaminho(['salesforce']));
  $('btn-caminho').addEventListener('click', () => {
    if (st.sel?.tipo === 'no') { destacarSelecao(); mapa.focar(chaveDe(st.sel.caminho), 1); anunciar('De volta ao caminho selecionado.'); }
  });
  const btnAnim = $('btn-animacao');
  // #19: rótulo fixo e o estado só em aria-pressed (pressionado = animações desligadas), para o leitor de tela não anunciar texto e estado contraditórios
  const marcarAnim = () => { btnAnim.setAttribute('aria-pressed', String(st.reduzir)); btnAnim.textContent = 'Reduzir animações'; };
  marcarAnim();
  btnAnim.addEventListener('click', () => { st.reduzir = !st.reduzir; mapa.setReduzirMovimento(st.reduzir); marcarAnim(); });
  function alternarLeitura(ligar?: boolean): void {
    const on = document.body.classList.toggle('modo-leitura', ligar);
    $('btn-leitura').setAttribute('aria-pressed', String(on));
    if (!on) mapa.redimensionar();
    ($('titulo-painel') ?? painel).focus();
  }
  $('btn-leitura').addEventListener('click', () => alternarLeitura());
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-visao]')) b.addEventListener('click', () => trocarVisao(b.dataset.visao as Visao));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-modo]')) b.addEventListener('click', () => trocarModo(b.dataset.modo as 'mapa' | 'lista'));

  containerMapa.addEventListener('keydown', (ev) => {
    const sel = st.sel?.tipo === 'no' ? st.sel.caminho : ['salesforce'];
    const cena = st.cena!;
    const chave = chaveDe(sel);
    const occ = cena.ocorrencias.find((x) => x.chave === chave);
    const irmaos = occ?.paiChave ? cena.ocorrencias.filter((x) => x.paiChave === occ.paiChave) : [];
    const i = irmaos.findIndex((x) => x.chave === chave);
    switch (ev.key) {
      case '+': case '=': mapa.zoom(1.25); break;
      case '-': mapa.zoom(0.8); break;
      case '0': mapa.enquadrar(); break;
      case 'c': case 'C': selecionarCaminho(['salesforce']); break;
      case 'Enter': case ' ': alternar(sel); break;
      case 'ArrowUp': if (sel.length > 1) selecionarCaminho(sel.slice(0, -1)); break;
      case 'ArrowDown': {
        const f = ind.filhos(st.visao, sel)[0];
        if (f) selecionarCaminho([...sel, f.id]);
        break;
      }
      case 'ArrowRight': if (irmaos.length) selecionarCaminho(irmaos[(i + 1) % irmaos.length].caminho); break;
      case 'ArrowLeft': if (irmaos.length) selecionarCaminho(irmaos[(i - 1 + irmaos.length) % irmaos.length].caminho); break;
      default: return;
    }
    ev.preventDefault();
  });

  // ------------------------------------------------------------ busca
  ligarBusca($<HTMLInputElement>('busca'), $('resultados'), { indice: indBusca, ind, rotulo, oculto, abrir: (id) => abrirId(id, undefined) });

  // ------------------------------------------------------------ URL e histórico
  function aplicarURL(u: EstadoURL, push: boolean): void {
    if (u.visao !== st.visao) { st.visao = u.visao; }
    if (u.modo !== st.modo) trocarModo(u.modo);
    marcarSegmentos();
    if (u.rel && !u.id) {
      atualizar();
      st.sel = { tipo: 'rel', relId: u.rel };
      abrirPainel();
      void renderizarRelacaoPorId(ctxPainel, painel, u.rel).catch(() => painel.append(h('p', { class: 'erro' }, `Relação ${u.rel} não encontrada.`)));
      return;
    }
    if (u.id && ind.no(u.id)) {
      const cam = u.caminho && u.caminho[u.caminho.length - 1] === u.id && ind.caminhoValido(u.caminho, st.visao) ? u.caminho : null;
      if (cam) { fecharTabela(); selecionarCaminho(cam, { push }); }
      else abrirId(u.id, undefined, { push });
      if (u.tabela && ind.no(u.tabela) && !TIPOS_FORA_DO_MAPA.has(ind.no(u.id)!.tipo)) void abrirTabela(u.tabela, u.foco);
      return;
    }
    if (u.id) anunciar(`Item ${u.id} não existe nesta versão dos dados.`);
    selecionarCaminho(['salesforce'], { push, focar: false, gaveta: false });
  }
  window.addEventListener('popstate', () => aplicarURL(lerURL(), false));
  const topo = document.querySelector<HTMLElement>('.topo')!;
  const medirTopo = () => document.documentElement.style.setProperty('--topo', `${topo.getBoundingClientRect().bottom}px`);
  new ResizeObserver(medirTopo).observe(topo);
  window.addEventListener('resize', () => { medirTopo(); mapa.redimensionar(); definirGaveta(estadoGaveta()); });

  for (const n of ind.nos.values()) {
    if (!n.logo) continue;
    logos.set(n.id, 'carregando');
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => { logos.set(n.id, 'ok'); atualizar(); };
    img.onerror = () => { logos.set(n.id, 'falhou'); };
    img.src = n.logo.url;
  }

  // tour guiado (#147): exemplos reais da interface; o cartão de boas-vindas só aparece na primeira visita e sem link direto
  const ganchosTour: GanchosTour = {
    selecionar: (c) => { if (st.visao !== 'funcionalidade') trocarVisao('funcionalidade', false); selecionarCaminho(c, { push: false, focar: true, gaveta: true }); },
    abrirId: (id) => abrirId(id, undefined, { push: false }),
    mostrarPainel: () => abrirPainel(),
    anunciar,
  };
  $('btn-tour').addEventListener('click', () => iniciarTour(ganchosTour));

  $('carregando').hidden = true;
  $('app').hidden = false;
  trocarModo(st.modo);
  aplicarURL(url, false);
  mapa.redimensionar();
  mapa.enquadrar(false);
  // ganchos de teste e medição (somente leitura)
  (window as unknown as Record<string, unknown>).__sfTutor = {
    nosRenderizados: () => mapa.quantidadeNos(),
    ponto: (alvo: { no?: string; relId?: string }) => mapa.pontoNaPagina(alvo),
    chaveDe: (id: string) => st.cena?.ocorrencias.find((o) => o.id === id)?.chave ?? null,
    selecao: () => (st.sel?.tipo === 'no' ? st.sel.caminho.join(SEP) : null),
    visao: () => st.visao,
    totalCatalogo: ind.nos.size,
    logo: (id: string) => logos.get(id) ?? null,
    caixasLogo: (id: string) => { const c = st.cena?.ocorrencias.find((o) => o.id === id)?.chave; return c ? mapa.caixasLogo(c) : null; },
    gaveta: () => estadoGaveta(),
    posicao: (id: string) => { const c = st.cena?.ocorrencias.find((o) => o.id === id)?.chave; return c ? mapa.posicaoDe(c) : null; },
    classes: (id: string) => { const c = st.cena?.ocorrencias.find((o) => o.id === id)?.chave; return c ? mapa.classesDe(c) : null; },
    pronto: true,
    folha: (id: string) => TIPOS_FOLHA.has(ind.no(id)?.tipo as never),
    tabela: () => st.tabela,
  };
  if (!url.id && !url.rel && !tourVisto()) mostrarBoasVindas(ganchosTour);
}

function mostrarErro(e: unknown): void {
  const c = $('carregando');
  c.hidden = false;
  limpar(c);
  const arquivo = e instanceof ErroCarga ? e.arquivo : 'dados';
  c.append(
    h('h1', null, 'Não foi possível carregar os dados do Metadata Desbugado'),
    h('p', { role: 'alert' }, String((e as Error)?.message ?? e)),
    h('p', null, `Arquivo: ${arquivo}. Os dados são gerados a partir de ai-help/claude/insumos-grafo/ com "npm run dados" (que valida a base antes de copiar).`),
    h('button', { type: 'button', class: 'btn', on: { click: () => location.reload() } }, 'Tentar de novo'),
  );
}

void iniciar();
