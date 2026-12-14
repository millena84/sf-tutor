// Painel de leitura: renderiza o cadastro de cada tipo de nó. O conteúdo vem das entidades do catálogo;
// aqui só há rótulos de interface. Chaves não tratadas aparecem em "Outros dados do cadastro".
import type { Afirmacao, Entidade, Fonte, InfoBuild, Manifesto } from '../data/tipos';
import type { Entidades } from '../data/carregador';
import { Indice, TIPOS_FOLHA, TIPOS_OBJETO, type Visao } from '../model/adaptador';
import {
  FORMA_DEFAULT, ICONE_TIPO, LIGACAO, NATUREZA_DOMINIO, NATUREZA_RECOMENDACAO, NOME_API, NOME_TIPO, OBRIGATORIEDADE, ORIGEM,
  CATEGORIA_NUVEM, PROPRIEDADES_API, TIPO_LICENCA, RECORTE, TIPO_AVANCADO, estadoRecorte, rotuloEstado,
} from '../rotulos';
import { copiar, h, limpar } from './dom';
import { ajustarNiveisDeTitulo, afirmacao, codigo, fontesEl, listaTexto, restantes, secao, selo, texto, valorEl } from './partes';
import type { ArestaClicada } from '../graph/mapa';

export interface CtxPainel {
  ind: Indice;
  entidades: Entidades;
  fontes: Record<string, Fonte>;
  manifesto: Manifesto;
  build: InfoBuild;
  cobertura: Record<string, unknown>;
  visao(): Visao;
  rotulo(id: string): string;
  abrir(id: string, contexto?: readonly string[]): void;
  abrirCaminho(caminho: readonly string[]): void;
  /** Abre a tabela de campos ou propriedades de um metadata type, estrutura auxiliar ou objeto; foco abre o detalhe de um item. */
  abrirTabela(dono: string, foco?: string): void;
  alternar(caminho: readonly string[]): void;
  expandido(caminho: readonly string[]): boolean;
  focarNoMapa(caminho: readonly string[]): void;
  link(id: string, caminho?: readonly string[]): string;
  abrirMetodo(): void;
  abrirRelacao(relId: string): void;
  motivoOculto(id: string): string | null;
  /** Abre a janela "Reportar erro" para um nó ou para um campo/propriedade da tabela dele. */
  reportar(id: string, caminho?: readonly string[], item?: { id: string; nome: string; estado?: string }): void;
}

const ent = <T = unknown>(e: Record<string, unknown>, k: string): T => e[k] as T;
const arr = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

let geracao = 0;

export async function renderizarNo(ctx: CtxPainel, alvo: HTMLElement, caminho: readonly string[]): Promise<void> {
  const minha = ++geracao;
  const id = caminho[caminho.length - 1];
  const no = ctx.ind.no(id);
  limpar(alvo);
  if (!no) {
    alvo.append(h('p', { class: 'erro' }, `Item ${id} não encontrado nos dados carregados.`));
    return;
  }
  alvo.append(cabecalho(ctx, caminho));
  const corpo = h('div', { class: 'corpo', 'aria-busy': 'true' }, h('p', { class: 'carregando' }, 'Carregando ficha…'));
  alvo.append(corpo);
  try {
    const paiId = TIPOS_FOLHA.has(no.tipo) ? no.pai! : id;
    const e = await ctx.entidades.obter(paiId);
    if (minha !== geracao) return;
    limpar(corpo);
    corpo.removeAttribute('aria-busy');
    const partes = corpoPorTipo(ctx, no.tipo, e, caminho);
    corpo.append(...partes.filter(Boolean) as Node[]);
    ajustarNiveisDeTitulo(corpo);
  } catch (err) {
    if (minha !== geracao) return;
    limpar(corpo);
    corpo.append(h('p', { class: 'erro', role: 'alert' }, `Não foi possível carregar a ficha: ${String((err as Error).message ?? err)}. O mapa continua navegável.`));
  }
}

function cabecalho(ctx: CtxPainel, caminho: readonly string[]): HTMLElement {
  const id = caminho[caminho.length - 1];
  const no = ctx.ind.no(id)!;
  const visao = ctx.visao();
  const total = ctx.ind.quantidadeFilhos(visao, caminho);
  const exp = ctx.expandido(caminho);
  const outros = ctx.ind.caminhosPara(id, visao).filter((c) => c.join('>') !== caminho.join('>'));
  const oculto = ctx.motivoOculto(id);
  const btnLink = h('button', { type: 'button', class: 'btn' }, 'Copiar link');
  btnLink.addEventListener('click', () => copiar(new URL(ctx.link(id, caminho), location.href).toString(), btnLink));
  const logo = no.logo ? h('img', { class: 'logo-marca', src: no.logo.url, alt: '', referrerpolicy: 'no-referrer', width: 56, height: 56 }) : null;
  logo?.addEventListener('error', () => logo.remove());
  return h('header', { class: 'cab-painel' },
    logo,
    h('p', { class: 'tipo-no' }, h('span', { class: `ico ico-${no.tipo}`, 'aria-hidden': 'true' }, ICONE_TIPO[no.tipo] || (no.sigla ?? '•')), NOME_TIPO[no.tipo]),
    h('h2', { id: 'titulo-painel', tabindex: -1 }, no.rotulo),
    no.rotulo_tecnico && no.rotulo_tecnico !== no.rotulo ? h('p', { class: 'nome-tecnico' }, no.rotulo_tecnico) : null,
    TIPOS_FOLHA.has(no.tipo) ? h('p', { class: 'nome-tecnico' }, id.replace(/^(obj|mdt|mdx):/, '')) : null,
    h('p', { class: 'linha-selos' }, no.recorte
      ? h('span', { class: `selo selo-recorte selo-recorte-${no.recorte}`, title: RECORTE[no.recorte].explicacao }, RECORTE[no.recorte].rotulo)
      : no.estado ? selo(no.estado) : null, no.tipo_tecnico ? h('span', { class: 'selo selo-tipo' }, no.tipo_tecnico) : null,
      ...(no.apis ?? []).map((a) => h('span', { class: 'selo selo-api' }, NOME_API[a] ?? a))),
    oculto ? h('p', { class: 'aviso' }, `Esmaecido pelos filtros: ${oculto}.`) : null,
    h('nav', { class: 'migalhas', 'aria-label': 'Caminho no mapa' },
      h('ol', null, caminho.map((c, i) => h('li', null,
        i === caminho.length - 1 ? h('span', { 'aria-current': 'location' }, ctx.rotulo(c))
          : h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho(caminho.slice(0, i + 1)) } }, ctx.rotulo(c)))))),
    h('div', { class: 'acoes' },
      total > 0 ? h('button', { type: 'button', class: 'btn btn-primario', 'aria-expanded': String(exp), on: { click: () => ctx.alternar(caminho) } },
        exp ? `Recolher (${total})` : `Expandir (${total} ${total === 1 ? 'item' : 'itens'})`) : null,
      h('button', { type: 'button', class: 'btn btn-mostrar-mapa', on: { click: () => ctx.focarNoMapa(caminho) } }, 'Mostrar no mapa'),
      btnLink,
      h('button', { type: 'button', class: 'btn btn-reportar', on: { click: () => ctx.reportar(id, caminho) } }, 'Reportar erro')),
    outros.length ? h('details', { class: 'outros-caminhos' },
      h('summary', null, `Também aparece em ${outros.length} outro${outros.length > 1 ? 's' : ''} caminho${outros.length > 1 ? 's' : ''} (mesma ficha)`),
      h('ul', null, outros.slice(0, 12).map((c) => h('li', null, h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho(c) } }, c.slice(1).map(ctx.rotulo).join(' › ')))))) : null,
  );
}

function corpoPorTipo(ctx: CtxPainel, tipo: string, e: Entidade, caminho: readonly string[]): (Node | null)[] {
  switch (tipo) {
    case 'salesforce': return painelSalesforce(ctx, e);
    case 'nuvem': return painelNuvem(ctx, e, caminho);
    case 'classificacao': return painelClassificacao(ctx, e, caminho);
    case 'subclassificacao': return painelSub(ctx, e, caminho);
    case 'funcionalidade': return painelFunc(ctx, e, caminho);
    case 'metadata_type': return painelMdt(ctx, e);
    case 'objeto_api':
    case 'objeto_api_juncao': return painelObj(ctx, e);
    default: return [h('p', null, 'Tipo de nó sem painel.')];
  }
}

// ------------------------------------------------------------------ Salesforce

function painelSalesforce(ctx: CtxPainel, e: Entidade): (Node | null)[] {
  const vb = ent<Record<string, string>>(e, 'versao_base') ?? {};
  const cob = ctx.cobertura as Record<string, Record<string, unknown>>;
  const mdt = cob.metadata_types ?? {};
  const obj = cob.objetos_api ?? {};
  const conceitos = arr<Record<string, string>>(e.conceitos);
  return [
    texto('O que é', e.o_que_e, { didatico: true }),
    h('div', { class: 'aviso aviso-logo' }, h('strong', null, 'Ícone: '), String(e.nota_logo ?? 'Este projeto não é afiliado à Salesforce.')),
    infoLogo(e),
    secao('Conceitos fundamentais', true, h('dl', { class: 'conceitos' }, conceitos.flatMap((c) => [
      h('dt', null, c.termo),
      h('dd', null, c.definicao, c.analogia ? h('p', { class: 'analogia' }, h('strong', null, 'Analogia: '), c.analogia, c.limite_analogia ? h('span', null, ` Limite: ${c.limite_analogia}`) : null) : null),
    ]))),
    secao('Como o mapa está organizado', true, texto('Organização', e.organizacao_do_mapa, { didatico: true }), texto('Relações entre produtos', e.relacoes_entre_produtos, { didatico: true }),
      listaTexto('Como navegar', arr(e.como_navegar))),
    secao('Versão, escopo e cobertura', true,
      h('dl', { class: 'kv' },
        h('dt', null, 'Versão da API'), h('dd', null, `${vb.api_version ?? '?'} (${vb.release ?? '?'})`),
        h('dt', null, 'Data de referência'), h('dd', null, vb.data_referencia ?? '?'),
        h('dt', null, 'Contrato de dados'), h('dd', null, `${ctx.manifesto.contrato.nome} ${ctx.manifesto.contrato.versao}`),
        h('dt', null, 'Insumos (build)'), h('dd', null, ctx.build.commit ? `commit ${ctx.build.commit}` : 'commit não informado', ctx.build.data_build ? ` · ${ctx.build.data_build}` : ''),
        h('dt', null, 'Metadata types'), h('dd', null, `${mdt.cadastrados ?? '?'} cadastrados de ${mdt.universo_v68 ?? '?'} no universo v68; ${mdt.estruturalmente_completos ?? '?'} com estrutura completa; ${mdt.pendentes_de_classificacao ?? '?'} ainda sem classificação Core`),
        h('dt', null, 'Objetos API'), h('dd', null, `${obj.catalogados ?? '?'} catalogados; ${obj.campos_listados ?? '?'} campos listados, ${obj.campos_explicados ?? '?'} explicados. ${obj.nota_universo ?? ''}`),
      ),
      h('p', { class: 'nota' }, 'Cobertura parcial: itens sem cadastro aparecem como "ainda não mapeado". Contagens completas em Método.'),
      h('button', { type: 'button', class: 'btn', on: { click: () => ctx.abrirMetodo() } }, 'Abrir Método e cobertura')),
    secao('Nuvens e temas', false,
      listaLinks(ctx, 'Nuvens / produtos', arr<string>(e.nuvens)), listaLinks(ctx, 'Temas', arr<string>(e.classificacoes))),
    secao('Fontes', false, fontesEl(ctx, arr(e.evidencias))),
    restantes(e, ['id', 'nome', 'nota_logo', 'logo_marca', 'o_que_e', 'conceitos', 'organizacao_do_mapa', 'relacoes_entre_produtos', 'como_navegar', 'nuvens', 'classificacoes', 'versao_base', 'estado', 'evidencias']),
  ];
}

// ------------------------------------------------------------------ Nuvem

/** De onde vem o ícone exibido (registro em config/marcas.json). */
function infoLogo(e: Entidade): HTMLElement | null {
  const l = e.logo_marca as { marca?: string; url?: string; fornecido_por?: string; pagina_origem?: string | null; verificacao?: string } | undefined;
  if (!l?.url) return null;
  const externo = /^https?:/.test(l.url);
  return secao('Ícone', false, h('dl', { class: 'kv' },
    h('dt', null, 'Descrição'), h('dd', null, String(l.marca ?? '')),
    externo ? [h('dt', null, 'Endereço'), h('dd', null, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.url))] : null,
    h('dt', null, 'Fornecido por'), h('dd', null, String(l.fornecido_por ?? '')),
    h('dt', null, 'Verificação'), h('dd', null, String(l.verificacao ?? ''))),
    h('p', { class: 'nota' }, externo
      ? 'A imagem é carregada do endereço registrado. Se não carregar, o mapa mostra um substituto. Salesforce e os nomes de produtos são marcas da Salesforce, Inc.; este projeto não é afiliado nem endossado pela Salesforce.'
      : 'Desenho próprio do projeto, servido pelo site; não é logo oficial. Salesforce e os nomes de produtos são marcas da Salesforce, Inc.; este projeto não é afiliado nem endossado pela Salesforce.'));
}

function categoriaNuvem(valor: unknown): Node | null {
  const c = CATEGORIA_NUVEM[String(valor ?? '')];
  if (!c) return null;
  return h('div', { class: 'campo-txt' }, h('h3', null, 'Onde roda', h('span', { class: 'marca-didatica', title: 'Classificação do projeto; não é nomenclatura oficial da Salesforce.' }, ' classificação do projeto')),
    h('p', null, h('strong', null, c.rotulo), ` — ${c.explicacao}`));
}

const ESTADO_INVENTARIO: Record<string, string> = {
  parcial: 'parcial (em andamento)',
  nao_iniciada: 'não iniciado: os tipos próprios desta nuvem ainda não foram inventariados',
};

/** Aviso de cobertura parcial de metadata types da nuvem (campo calculado na geração dos dados). */
function avisoCoberturaNuvem(e: Entidade): HTMLElement {
  const c = (e.cobertura_derivada ?? {}) as {
    metadata_types_ligados?: number; decididos_sem_ficha?: number | null; pendentes_recorte_core?: number | null;
    pendentes_provaveis?: number | null; nota?: string;
  };
  const itens: (HTMLElement | null)[] = [
    h('li', null, `No mapa: ${c.metadata_types_ligados ?? '?'} metadata types ligados a esta nuvem pelas funcionalidades.`),
    c.decididos_sem_ficha ? h('li', null, `Já atribuídos a esta nuvem no recorte Core, mas ainda sem ficha: ${c.decididos_sem_ficha}.`) : null,
    c.pendentes_recorte_core != null ? h('li', null, `Ainda sem recorte Core no inventário: ${c.pendentes_recorte_core} tipos` +
      (c.pendentes_provaveis ? `; pela triagem feita só pelo nome (inferida), cerca de ${c.pendentes_provaveis} parecem desta nuvem.` : '.')) : null,
  ];
  return h('div', { class: 'aviso aviso-cobertura', role: 'note' },
    h('p', null, h('strong', null, 'Cobertura parcial. '),
      String(c.nota ?? 'A lista de metadata types desta nuvem ainda não está completa.')),
    h('ul', { class: 'lista' }, itens));
}

function painelNuvem(ctx: CtxPainel, e: Entidade, caminho: readonly string[]): (Node | null)[] {
  const lic = ent<Afirmacao & { itens?: Record<string, unknown>[] }>(e, 'licencas');
  const cas = arr<{ classificacao: string; subclassificacoes: { subclassificacao: string; funcionalidades: string[] }[] }>(e.classificacoes_aplicaveis);
  const funcs = cas.flatMap((c) => c.subclassificacoes.flatMap((s) => s.funcionalidades));
  const unicas = [...new Set(funcs)];
  const compart = unicas.filter((f) => (ctx.ind.nuvensDaFunc.get(f) ?? []).length > 1);
  const agrupamento = e.natureza === 'agrupamento_didatico';
  return [
    agrupamento ? h('p', { class: 'nota' }, h('strong', null, 'Agrupamento criado por este projeto. '),
      String(e.nota_natureza ?? 'Não é um produto nem uma nuvem oficial da Salesforce.')) : null,
    avisoCoberturaNuvem(e),
    texto('Resumo', e.resumo, { didatico: true }),
    categoriaNuvem(e.categoria),
    listaTexto(agrupamento ? 'Nome do agrupamento (do projeto) e aliases' : 'Nome oficial e aliases', [String(e.nome_oficial ?? ''), ...arr<string>(e.aliases).map((a) => `Alias: ${a}`)]),
    texto('O que é', e.o_que_e, { didatico: true }),
    listaTexto('Casos de uso', arr(e.casos_de_uso)),
    afirmacao(ctx, 'Contexto tecnológico', ent<Afirmacao>(e, 'contexto_tecnico')),
    secao('Licenças e requisitos', true,
      lic ? h('div', null,
        h('p', null, selo(lic.estado), ' ', lic.nota ?? ''),
        h('ul', { class: 'lista' }, arr<Record<string, unknown>>(lic.itens).map((i) => h('li', null,
          h('strong', null, String(i.nome)), ` — ${TIPO_LICENCA[String(i.tipo)] ?? String(i.tipo)}`, fontesEl(ctx, arr(i.evidencias))))),
        h('p', { class: 'nota' }, 'Licença de usuário, licença de permission set, edição e add-on são coisas diferentes. Preços não são registrados.'),
      ) : h('p', { class: 'vazio' }, 'Licenças não registradas.')),
    secao(`Funcionalidades (${unicas.length})`, true,
      h('p', { class: 'nota' }, `${unicas.length - compart.length} aparecem só nesta nuvem no catálogo atual; ${compart.length} são compartilhadas com outras nuvens (mesma ficha).`),
      ...cas.map((c) => h('div', { class: 'grupo-func' },
        h('h3', null, ctx.rotulo(c.classificacao)),
        ...c.subclassificacoes.map((s) => h('div', null, h('p', { class: 'sub-rotulo' }, ctx.rotulo(s.subclassificacao)),
          h('ul', { class: 'lista-links' }, s.funcionalidades.map((f) => h('li', null,
            h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho([...caminho, c.classificacao, s.subclassificacao, f]) } }, ctx.rotulo(f)),
            compart.includes(f) ? h('span', { class: 'selo selo-compart' }, 'compartilhada') : null)))))))),
    listaTexto('Dependências', arr(e.dependencias)),
    listaTexto('Limites e pontos de atenção', arr(e.limites)),
    texto('Inventário desta nuvem', ESTADO_INVENTARIO[String(e.cobertura_inventario)] ?? e.cobertura_inventario),
    secao('Fontes', false, fontesEl(ctx, arr(e.evidencias))),
    infoLogo(e),
    restantes(e, ['id', 'nome_oficial', 'natureza', 'nota_natureza', 'logo_marca', 'aliases', 'sigla', 'categoria', 'resumo', 'o_que_e', 'casos_de_uso', 'contexto_tecnico', 'licencas', 'classificacoes_aplicaveis', 'dependencias', 'limites', 'cobertura_inventario', 'cobertura_derivada', 'estado', 'evidencias']),
  ];
}

// ------------------------------------------------------------------ Tema (classificação / subclassificação nos dados)

type Ev = { fonte: string; secao?: string; nota?: string };
interface FuncDerivada { id: string; principal: boolean; tema_principal?: string; pre_requisitos?: string[]; alertas?: string[]; exemplo?: string }
interface Derivado {
  funcionalidades: FuncDerivada[];
  metadata_types: { id: string; suporte_cli?: string; nota_suporte?: string | null; estrutura?: string; funcionalidades: string[] }[];
  objetos_api: { id: string; apis: { api: string; estado: string }[]; funcionalidades: string[] }[];
  dependencias: { rel: string; origem: string; via?: string | null; destino: string; destino_no_tema: boolean; estado: string }[];
  temas_sem_funcionalidade: string[];
}
interface Bloco { texto?: string; evidencias?: Ev[] }
interface ParaIniciantes { explicacao: string; exemplo: string; analogia?: { texto: string; limite: string }; por_onde_comecar?: string[]; evidencias?: Ev[] }
interface ItemAvancado { tipo: string; titulo: string; texto: string; evidencias: Ev[] }

/** Lista curta e clicável (vírgulas), para economizar altura no celular. */
function linksEmLinha(ctx: CtxPainel, ids: string[], extra?: (id: string) => Node | string | null, max = 12): HTMLElement {
  if (ids.length > max) {
    // listas longas (ex.: dezenas de metadata types) ficam recolhidas para não ocupar a tela do celular
    return h('div', null, linksEmLinha(ctx, ids.slice(0, max), extra, max),
      h('details', { class: 'mais-itens' }, h('summary', null, `Ver os outros ${ids.length - max}`), linksEmLinha(ctx, ids.slice(max), extra, Infinity)));
  }
  const p = h('p', { class: 'links-linha' });
  ids.forEach((id, i) => {
    if (i) p.append(', ');
    p.append(h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(id) } }, ctx.rotulo(id)));
    const x = extra?.(id);
    if (x) p.append(typeof x === 'string' ? x : x);
  });
  return p;
}

function fontesCamada(ctx: CtxPainel, evs?: Ev[]): HTMLElement | null {
  if (!evs?.length) return null;
  return h('details', { class: 'fontes-camada' }, h('summary', null, `Fontes (${evs.length})`), fontesEl(ctx, evs));
}

function textoSuporte(m: Derivado['metadata_types'][number]): string {
  if (m.suporte_cli === 'suportado') return 'suportado pelo Salesforce CLI';
  if (m.suporte_cli === 'suportado_com_ressalvas') return m.nota_suporte === 'Supports deploy/retrieve but not source tracking'
    ? 'deploy e retrieve pelo Salesforce CLI, sem source tracking' : `com ressalvas no Salesforce CLI (${m.nota_suporte ?? 'ver fonte'})`;
  return m.suporte_cli ? `Salesforce CLI: ${m.suporte_cli}` : 'suporte no Salesforce CLI não registrado';
}

const NOME_API_CURTO: Record<string, string> = { padrao: 'API padrão', tooling: 'Tooling API' };
function textoApi(a: { api: string; estado: string }): string {
  const n = NOME_API_CURTO[a.api] ?? a.api;
  if (a.estado === 'verificado') return n;
  if (a.estado === 'nao_exposto') return `${n}: não exposto`;
  if (a.estado === 'desconhecido') return `${n}: não investigada`;
  return `${n}: ${rotuloEstado(a.estado)}`;
}

/**
 * "Sobre este tema": três camadas com os mesmos rótulos e a mesma ordem em todos os temas.
 * O conteúdo de cada camada é específico do tema: texto curado (para_iniciantes, encadeamento, avancado) quando existe,
 * mais o resumo técnico calculado pelo gerador (campo "derivado"). Sem texto curado, cai no texto genérico.
 */
function sobreTema(ctx: CtxPainel, e: Entidade): HTMLElement | null {
  const c = ctx.ind.conteudoDoTema(e.id);
  const d = (e.derivado ?? null) as Derivado | null;
  const refs = arr<Ev>(e.referencias_oficiais);
  const rec = estadoRecorte(e.estado, refs.length > 0);
  const didatico = e.natureza === 'curadoria_didatica';
  const pai = typeof e.classificacao === 'string' ? e.classificacao : null;
  const ehCls = ctx.ind.no(e.id)?.tipo === 'classificacao';
  const pi = (e.para_iniciantes ?? null) as ParaIniciantes | null;
  const enc = (e.encadeamento ?? null) as Bloco | null;
  const avc = arr<ItemAvancado>(e.avancado);
  const aviso = didatico ? 'Tema criado por este projeto para organizar o estudo; não é uma categoria oficial da Salesforce.' : `Natureza: ${String(e.natureza ?? 'não informada')}`;

  // camada 1
  const c1 = pi
    ? [
      h('p', null, pi.explicacao, h('span', { class: 'marca-didatica', title: 'Redação do projeto a partir das fontes citadas; não é texto oficial.' }, ' explicação do projeto')),
      h('p', null, h('strong', null, 'Exemplo: '), pi.exemplo),
      pi.analogia ? h('div', { class: 'analogia' }, h('p', null, h('strong', null, 'Analogia: '), pi.analogia.texto),
        h('p', { class: 'nota' }, h('strong', null, 'Onde a analogia para: '), pi.analogia.limite)) : null,
      pi.por_onde_comecar?.length ? h('div', { class: 'comece-por' }, h('strong', null, 'Comece por: '), linksEmLinha(ctx, pi.por_onde_comecar)) : null,
      h('p', { class: 'nota' }, aviso),
      fontesCamada(ctx, pi.evidencias),
    ]
    : [h('p', null, didatico
      ? 'Tema criado por este projeto para organizar o estudo. Não é uma categoria oficial da Salesforce: a documentação oficial pode agrupar os mesmos assuntos de outro jeito.'
      : aviso)];

  // camada 2
  const funcs = d?.funcionalidades ?? [];
  const c2: (Node | null)[] = [];
  if (enc?.texto) c2.push(h('h4', null, ehCls ? 'Como as partes se ligam' : 'Como se encaixa no tema de cima'), h('p', null, enc.texto), fontesCamada(ctx, enc.evidencias));
  if (d && (funcs.length || c.temas)) {
    if (funcs.length) {
      c2.push(h('h4', null, `Funcionalidades (${funcs.length})`), linksEmLinha(ctx, funcs.map((f) => f.id), (id) => {
        const f = funcs.find((x) => x.id === id);
        return f && !f.principal && f.tema_principal ? h('span', { class: 'nota' }, ` (lugar principal: ${ctx.rotulo(f.tema_principal)})`) : null;
      }));
    }
    if (d.metadata_types.length) c2.push(h('h4', null, `Metadata types (${d.metadata_types.length})`), linksEmLinha(ctx, d.metadata_types.map((m) => m.id)));
    if (d.objetos_api.length) c2.push(h('h4', null, `Objetos API (${d.objetos_api.length})`), linksEmLinha(ctx, d.objetos_api.map((o) => o.id)));
    if (d.temas_sem_funcionalidade.length) c2.push(h('h4', null, 'Ainda sem funcionalidades catalogadas'), h('p', { class: 'vazio' }, d.temas_sem_funcionalidade.map((t) => ctx.rotulo(t)).join(', ')));
    c2.push(h('p', { class: 'nota' }, 'Metadata types e objetos API vêm das funcionalidades do tema; um mesmo item pode servir a vários temas.'));
  } else if (!funcs.length) {
    c2.push(h('p', { class: 'vazio' }, 'Ainda não mapeado: nenhuma funcionalidade catalogada neste tema.'));
  }

  // camada 3
  const c3: (Node | null)[] = [];
  for (const it of avc) {
    c3.push(h('div', { class: 'item-avancado' }, h('h4', null, `${TIPO_AVANCADO[it.tipo] ?? it.tipo}: ${it.titulo}`), h('p', null, it.texto), fontesCamada(ctx, it.evidencias)));
  }
  if (d?.metadata_types.length) {
    const completas = d.metadata_types.filter((m) => m.estrutura === 'completa').length;
    c3.push(h('div', { class: 'item-avancado' }, h('h4', null, 'Implantação: suporte no Salesforce CLI'),
      h('ul', { class: 'lista' }, d.metadata_types.map((m) => h('li', null,
        h('button', { type: 'button', class: 'link', ...tipoComoDescricao(ctx, m.id), ...nomeComTipo(ctx, m.id), on: { click: () => ctx.abrir(m.id) } }, ctx.rotulo(m.id)), ` — ${textoSuporte(m)}`))),
      h('p', { class: 'nota' }, `Estrutura do XML catalogada por completo em ${completas} de ${d.metadata_types.length}.`)));
  }
  if (d?.objetos_api.length) {
    c3.push(h('div', { class: 'item-avancado' }, h('h4', null, 'Acesso por API'),
      h('ul', { class: 'lista' }, d.objetos_api.map((o) => h('li', null,
        h('button', { type: 'button', class: 'link', ...tipoComoDescricao(ctx, o.id), ...nomeComTipo(ctx, o.id), on: { click: () => ctx.abrir(o.id) } }, ctx.rotulo(o.id)),
        ` — ${o.apis.length ? o.apis.map(textoApi).join('; ') : 'exposição não registrada'}`)))));
  }
  if (d?.dependencias.length) {
    c3.push(h('div', { class: 'item-avancado' }, h('h4', null, 'Dependências entre componentes'),
      h('p', { class: 'nota' }, 'Referências documentadas: ajudam a prever a ordem de implantação e o impacto de uma mudança.'),
      h('ul', { class: 'lista' }, d.dependencias.map((x) => h('li', null,
        h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(x.origem) } }, ctx.rotulo(x.origem)),
        x.via ? ` (${x.via})` : '', ' → ',
        h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(x.destino) } }, ctx.rotulo(x.destino)),
        x.destino_no_tema ? '' : h('span', { class: 'nota' }, ' · fora deste tema'))))));
  }
  const alertas = funcs.filter((f) => f.alertas?.length);
  if (alertas.length) {
    c3.push(h('div', { class: 'item-avancado' }, h('h4', null, 'Pontos de atenção das funcionalidades'),
      h('ul', { class: 'lista' }, alertas.flatMap((f) => f.alertas!.map((a) => h('li', null,
        h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(f.id) } }, ctx.rotulo(f.id)), `: ${a}`))))));
  }
  const recorte = h('details', { class: 'sobre-recorte' },
    h('summary', null, 'Sobre o recorte deste tema'),
    h('p', null, h('strong', null, rec.rotulo), `: ${rec.explicacao}`),
    e.nota_estado ? h('p', { class: 'nota' }, String(e.nota_estado)) : null,
    e.escopo ? h('h4', null, 'O que entra neste tema') : null,
    e.escopo ? h('p', null, String(e.escopo)) : null,
    e.fora_do_escopo ? h('h4', null, 'O que fica fora e onde procurar') : null,
    e.fora_do_escopo ? h('p', null, String(e.fora_do_escopo)) : null,
    h('h4', null, 'Correspondência com referências oficiais'),
    refs.length
      ? h('div', null,
        h('p', { class: 'nota' }, 'Cada referência diz se a área oficial cobre o tema, cobre só parte dele ou é mais ampla que ele.'),
        fontesEl(ctx, refs))
      : pai
        ? h('p', { class: 'vazio' }, 'Nenhuma referência oficial própria. Veja as do tema de cima: ',
          h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(pai) } }, ctx.rotulo(pai)), '.')
        : h('p', { class: 'vazio' }, 'Nenhuma referência oficial registrada: o recorte ainda não foi cruzado com a documentação.'),
    h('p', { class: 'nota' }, 'Nos dados do projeto, este nível se chama ', h('code', null, ehCls ? 'classificacao' : 'subclassificacao'),
      '. "Tema" é a tradução didática usada na interface.'));
  if (!c3.length) c3.push(h('p', { class: 'vazio' }, 'Ainda sem decisões técnicas registradas para este tema.'));
  const avancado = h('details', { class: 'secao camada-avancada' }, h('summary', null, 'Nível avançado'), ...c3.filter(Boolean) as Node[], recorte);

  return secao('Sobre este tema', true,
    h('div', { class: 'camada' }, h('h3', null, 'Para quem está começando'), ...c1.filter(Boolean) as Node[]),
    h('div', { class: 'camada' }, h('h3', null, 'Para quem já conhece Salesforce'), ...c2.filter(Boolean) as Node[]),
    avancado,
  );
}

/** Pré-requisitos e exemplos das funcionalidades do tema (do cadastro de cada funcionalidade). */
function prereqTema(ctx: CtxPainel, e: Entidade): HTMLElement | null {
  const funcs = ((e.derivado as Derivado | undefined)?.funcionalidades ?? []).filter((f) => f.pre_requisitos?.length || f.exemplo);
  if (!funcs.length) return null;
  return secao('Pré-requisitos e exemplos das funcionalidades', false,
    h('ul', { class: 'lista' }, funcs.map((f) => h('li', null,
      h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(f.id) } }, ctx.rotulo(f.id)),
      f.pre_requisitos?.length ? h('p', null, h('strong', null, 'Pré-requisitos: '), f.pre_requisitos.join(' ')) : null,
      f.exemplo ? h('p', null, h('strong', null, 'Exemplo: '), f.exemplo) : null))),
    h('p', { class: 'nota' }, 'Vêm do cadastro de cada funcionalidade, com as fontes na ficha dela.'));
}

function painelClassificacao(ctx: CtxPainel, e: Entidade, caminho: readonly string[]): (Node | null)[] {
  const subs = arr<string>(e.subclassificacoes);
  const visao = ctx.visao();
  return [
    texto('O que agrupa', e.descricao, { didatico: true }),
    sobreTema(ctx, e),
    secao(`Temas dentro deste tema (${subs.length})`, true, h('ul', { class: 'lista-links' }, subs.map((s) => {
      const n = ctx.ind.quantidadeFilhos('funcionalidade', ['salesforce', e.id, s]);
      const noCaminho = visao === 'funcionalidade' ? [...caminho, s] : null;
      return h('li', null,
        noCaminho ? h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho(noCaminho) } }, ctx.rotulo(s)) : h('span', null, ctx.rotulo(s)),
        h('span', { class: n ? 'contagem' : 'contagem vazio' }, n ? ` ${n} funcionalidade${n > 1 ? 's' : ''}` : ' ainda não mapeado'));
    }))),
    prereqTema(ctx, e),
    restantes(e, ['id', 'nome', 'nome_curto', 'sigla', 'natureza', 'descricao', 'escopo', 'fora_do_escopo', 'para_iniciantes', 'encadeamento', 'avancado', 'derivado', 'subclassificacoes', 'referencias_oficiais', 'estado', 'nota_estado']),
  ];
}

function painelSub(ctx: CtxPainel, e: Entidade, caminho: readonly string[]): (Node | null)[] {
  const funcs = arr<string>(e.funcionalidades);
  const principais = new Set((ctx.ind.saindo.get(e.id) ?? []).filter((a) => a.tipo === 'classificacao_principal').map((a) => a.destino));
  const nestaVisao = ctx.ind.filhos(ctx.visao(), caminho).map((f) => f.id);
  return [
    texto('O que agrupa', e.descricao, { didatico: true }),
    h('p', null, 'Faz parte do tema: ', h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(String(e.classificacao)) } }, ctx.rotulo(String(e.classificacao)))),
    sobreTema(ctx, e),
    secao(`Funcionalidades (${funcs.length})`, true, funcs.length
      ? h('ul', { class: 'lista-links' }, funcs.map((f) => h('li', null,
        nestaVisao.includes(f) ? h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho([...caminho, f]) } }, ctx.rotulo(f))
          : h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(f, caminho) } }, ctx.rotulo(f)),
        h('span', { class: 'selo' }, principais.has(f) ? 'principal' : 'secundária'))))
      : h('p', { class: 'vazio' }, 'Ainda não mapeado: nenhuma funcionalidade catalogada neste tema.')),
    prereqTema(ctx, e),
    restantes(e, ['id', 'nome', 'sigla', 'classificacao', 'natureza', 'descricao', 'escopo', 'fora_do_escopo', 'para_iniciantes', 'encadeamento', 'avancado', 'derivado', 'funcionalidades', 'referencias_oficiais', 'estado', 'nota_estado']),
  ];
}

// ------------------------------------------------------------------ Funcionalidade

function painelFunc(ctx: CtxPainel, e: Entidade, caminho: readonly string[]): (Node | null)[] {
  const rep = ent<{ metadata_types: { ref: string; papel: string }[]; objetos_api: { ref: string; papel: string }[]; codigo?: string[]; interface?: string[]; ausencias: Record<string, unknown>[] }>(e, 'representacoes');
  const cp = ent<{ classificacao: string; subclassificacao: string }>(e, 'classificacao_principal');
  const cs = arr<{ classificacao: string; subclassificacao: string; motivo?: string }>(e.classificacoes_secundarias);
  const nuvens = ctx.ind.nuvensDaFunc.get(e.id) ?? [];
  const rec = arr<{ texto: string; natureza?: string }>(e.recomendacoes);
  return [
    texto('O que é', e.o_que_e, { didatico: true }),
    texto('Para que serve', e.finalidade, { didatico: true }),
    texto('Exemplo', e.exemplo, { didatico: true }),
    secao('Representações técnicas', true,
      repLista(ctx, 'Metadata types (XML)', rep?.metadata_types ?? [], caminho),
      repLista(ctx, 'Objetos consultáveis via API', rep?.objetos_api ?? [], caminho),
      listaTexto('Código e recursos de API', arr<string>(rep?.codigo)),
      listaTexto('Interface', arr<string>(rep?.interface)),
      ...(rep?.ausencias ?? []).map((a) => h('div', { class: `afirmacao estado-${String(a.estado)}` },
        h('h3', null, `Sem ${a.tipo === 'metadata_type' ? 'metadata type (XML)' : a.tipo === 'objeto_api' ? 'objeto API' : String(a.tipo)}`, ' ', selo(String(a.estado))),
        h('p', null, String(a.motivo ?? '')), fontesEl(ctx, arr(a.evidencias))))),
    afirmacao(ctx, 'Caminho no Setup', ent<Afirmacao>(e, 'setup')),
    listaTexto('Pré-requisitos, edições e permissões', arr(e.pre_requisitos)),
    secao('Nuvens e temas', true,
      h('h3', null, 'Nuvens / produtos'),
      nuvens.length ? h('ul', { class: 'lista-links' }, nuvens.map((n) => h('li', null, h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(n) } }, ctx.rotulo(n))))) : h('p', { class: 'vazio' }, 'Nenhuma nuvem associada no catálogo.'),
      h('h3', null, 'Tema principal'),
      cp ? h('p', null, `${ctx.rotulo(cp.classificacao)} › ${ctx.rotulo(cp.subclassificacao)}`) : null,
      cs.length ? h('div', null, h('h3', null, 'Também aparece nos temas'), h('ul', { class: 'lista' }, cs.map((c) => h('li', null, `${ctx.rotulo(c.classificacao)} › ${ctx.rotulo(c.subclassificacao)}`, c.motivo ? h('span', { class: 'nota' }, ` — ${c.motivo}`) : null)))) : null),
    rec.length ? secao('Recomendações', false, h('ul', { class: 'lista' }, rec.map((r) => h('li', null, r.texto, h('span', { class: 'selo' }, NATUREZA_RECOMENDACAO[r.natureza ?? ''] ?? r.natureza ?? ''))))) : null,
    listaTexto('Alertas', arr(e.alertas)),
    listaTexto('Limitações conhecidas', arr(e.limitacoes)),
    listaTexto('Aliases e termos de busca', [...new Set([...arr<string>(e.aliases), ...arr<string>(e.termos_busca)])]),
    secao('Fontes', false, fontesEl(ctx, arr(e.evidencias))),
    restantes(e, ['id', 'nome', 'nome_tecnico', 'aliases', 'termos_busca', 'o_que_e', 'finalidade', 'exemplo', 'classificacao_principal', 'classificacoes_secundarias', 'representacoes', 'setup', 'recomendacoes', 'alertas', 'limitacoes', 'estado', 'evidencias', 'pre_requisitos']),
  ];
}

/** #19: o tipo do nó como descrição do link, para distinguir nomes iguais (o metadata type PermissionSet e o objeto PermissionSet). */
function tipoComoDescricao(ctx: CtxPainel, id: string): { title?: string } {
  const t = ctx.ind.nos.get(id)?.tipo;
  return t ? { title: NOME_TIPO[t] } : {};
}

/**
 * Nome acessível do link com o tipo junto: "PermissionSet, Metadata type (XML)". O title sozinho não basta, porque
 * vários leitores de tela não o leem, e os dois "PermissionSet" (metadata type e objeto) soavam iguais. O texto visível
 * não muda e é o começo do nome (WCAG 2.5.3). Usa aria-label: um span oculto viraria "PermissionSet , Metadata…" no Chrome.
 */
function nomeComTipo(ctx: CtxPainel, id: string): { 'aria-label'?: string } {
  const t = ctx.ind.nos.get(id)?.tipo;
  return t ? { 'aria-label': `${ctx.rotulo(id)}, ${NOME_TIPO[t]}` } : {};
}

function repLista(ctx: CtxPainel, titulo: string, itens: { ref: string; papel: string }[], caminho: readonly string[]): HTMLElement | null {
  if (!itens.length) return null;
  return h('div', null, h('h3', null, titulo), h('ul', { class: 'lista-links' }, itens.map((r) => h('li', null,
    h('button', { type: 'button', class: 'link', ...tipoComoDescricao(ctx, r.ref), ...nomeComTipo(ctx, r.ref), on: { click: () => ctx.abrirCaminho([...caminho, r.ref]) } }, ctx.rotulo(r.ref)),
    h('span', { class: 'nota' }, ` — ${r.papel}`)))));
}

// ------------------------------------------------------------------ Metadata type / estrutura

function arquivo(v: unknown): string {
  const o = v as { pasta?: string; arquivo?: string };
  return o && typeof o === 'object' ? `Pasta ${o.pasta ?? '?'} · arquivo ${o.arquivo ?? '?'}` : String(v);
}

function painelMdt(ctx: CtxPainel, e: Entidade): (Node | null)[] {
  const arqs = ent<Record<string, Afirmacao>>(e, 'arquivos') ?? {};
  const disp = ent<Record<string, string | null>>(e, 'disponibilidade') ?? {};
  const ex = ent<{ xml: string; natureza?: string; nota?: string }>(e, 'exemplo_xml');
  const funcs = ctx.ind.funcsDoItem.get(e.id) ?? [];
  return [
    texto('O que é', e.o_que_e, { didatico: true }),
    texto('Para que serve', e.finalidade, { didatico: true }),
    secao('Arquivo no projeto Salesforce', true,
      afirmacao(ctx, 'Source format (projeto do Salesforce CLI)', arqs.source_format, (v) => arquivo(v)),
      afirmacao(ctx, 'Formato da Metadata API (pacote)', arqs.metadata_api_format, (v) => arquivo(v)),
      arqs.curinga_package_xml ? afirmacao(ctx, 'Curinga (*) no package.xml', arqs.curinga_package_xml, (v) => (v ? 'suportado' : 'não se aplica a este tipo individual')) : null,
      h('p', { class: 'nota' }, 'Source format é o formato decomposto do projeto local; o formato da Metadata API é o do pacote implantado.')),
    afirmacao(ctx, 'Caminho no Setup', ent<Afirmacao>(e, 'setup')),
    h('p', null, h('strong', null, 'Disponível desde a versão: '), disp.desde_versao ?? 'não informado', disp.ate_versao ? ` · até ${disp.ate_versao}` : '', ' ', selo(disp.estado ?? undefined)),
    afirmacao(ctx, 'Suporte no Salesforce CLI', ent<Afirmacao>(e, 'suporte_cli')),
    e.componente_filho_de ? texto('Componente filho de', e.componente_filho_de) : null,
    ex?.xml ? codigo('Exemplo XML', ex.xml, 'XML', `${ex.natureza === 'didatico_projeto' ? 'Exemplo didático do projeto, sem dados reais. ' : ''}${ex.nota ?? ''}`) : h('p', { class: 'vazio' }, 'Exemplo XML ainda não registrado no cadastro.'),
    botaoTabela(ctx, e.id, arr(e.propriedades), 'Propriedades XML', 'propriedades', 'As'),
    estruturas(ctx, arr<string>(e.estruturas)),
    coberturaEl(e),
    relacoes(ctx, e.id),
    funcs.length ? listaLinks(ctx, 'Funcionalidades que usam este tipo', funcs) : null,
    listaTexto('Recomendações', arr<{ texto: string }>(e.recomendacoes).map((r) => r.texto)),
    listaTexto('Pontos de atenção', arr(e.alertas)),
    listaTexto('Divergências encontradas na documentação', arr(e.divergencias_documentais)),
    secao('Fontes', false, fontesEl(ctx, arr(e.evidencias))),
    restantes(e, ['id', 'nome', 'o_que_e', 'finalidade', 'estende', 'arquivos', 'disponibilidade', 'suporte_cli', 'setup', 'propriedades', 'estruturas', 'cobertura', 'recomendacoes', 'alertas', 'divergencias_documentais', 'estado', 'evidencias', 'exemplo_xml', 'componente_filho_de']),
  ];
}

function estruturas(ctx: CtxPainel, ids: string[]): HTMLElement | null {
  if (!ids.length) return null;
  return secao(`Estruturas auxiliares usadas (${ids.length})`, false, h('ul', { class: 'lista-links' }, ids.map((s) => h('li', null, h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirTabela(s) } }, ctx.rotulo(s))))),
    h('p', { class: 'nota' }, 'Cada estrutura abre como tabela de propriedades.'));
}

// ------------------------------------------------------------------ Objeto API

function painelObj(ctx: CtxPainel, e: Entidade): (Node | null)[] {
  const exps = arr<Record<string, unknown>>(e.exposicoes);
  const cons = arr<{ api: string; soql: string; contexto?: string; validacao?: string }>(e.consultas);
  const apex = ent<{ consulta_soql_direta?: Afirmacao; nota?: string }>(e, 'apex');
  const funcs = ctx.ind.funcsDoItem.get(e.id) ?? [];
  return [
    texto('O que é', e.o_que_e, { didatico: true }),
    texto('Papel na funcionalidade', e.papel, { didatico: true }),
    e.juncao ? h('p', { class: 'aviso' }, 'Objeto de junção: liga registros de dois objetos. Tem o mesmo nível de documentação dos demais, com todos os campos.') : null,
    h('p', { class: 'nota' }, 'Objeto consultável via API: é a interface pública documentada, não uma tabela física interna da Salesforce.'),
    secao('APIs de acesso e operações', true, ...exps.map((x) => h('div', { class: `afirmacao estado-${String(x.estado)}` },
      h('h3', null, NOME_API[String(x.api)] ?? String(x.api), ' ', selo(String(x.estado))),
      arr<string>(x.chamadas).length ? h('p', null, h('strong', null, 'Chamadas suportadas: '), arr<string>(x.chamadas).join(', ')) : null,
      x.acesso_especial ? h('p', null, h('strong', null, 'Permissões e restrições: '), String(x.acesso_especial)) : null,
      x.desde_versao ? h('p', null, `Desde a versão ${String(x.desde_versao)}`) : null,
      x.nota ? h('p', { class: 'nota' }, String(x.nota)) : null,
      fontesEl(ctx, arr(x.evidencias)))),
      h('p', { class: 'nota' }, 'API padrão e Tooling API não são equivalentes; cada exposição é verificada separadamente.')),
    secao('Consultas e Apex', true,
      ...cons.map((c) => codigo(`Consulta SOQL (${NOME_API[c.api] ?? c.api})`, c.soql, 'SOQL', `${c.contexto ?? ''} Validação: ${c.validacao === 'documental' ? 'documental, não executada em org' : c.validacao ?? '?'}. O exemplo não é executado por esta página.`)),
      apex ? afirmacao(ctx, 'Consulta SOQL direta em Apex', apex.consulta_soql_direta ?? null, (v) => (v ? 'sim' : 'não')) : null,
      apex?.nota ? h('p', { class: 'nota' }, apex.nota) : null),
    afirmacao(ctx, 'Caminho no Setup', ent<Afirmacao>(e, 'setup')),
    e.dominio_dinamico_de_campos ? texto('Campos dinâmicos', e.dominio_dinamico_de_campos) : null,
    botaoTabela(ctx, e.id, arr(e.campos), 'Campos', 'campos', 'Os'),
    coberturaEl(e),
    relacoes(ctx, e.id, true),
    funcs.length ? listaLinks(ctx, 'Funcionalidades', funcs) : null,
    listaTexto('Alertas', arr(e.alertas)),
    secao('Fontes', false, fontesEl(ctx, arr(e.evidencias))),
    restantes(e, ['id', 'nome', 'o_que_e', 'papel', 'exposicoes', 'campos', 'consultas', 'apex', 'juncao', 'setup', 'cobertura', 'alertas', 'estado', 'evidencias', 'dominio_dinamico_de_campos']),
  ];
}

// ------------------------------------------------------------------ tabela de campos e propriedades

/** No painel do metadata type ou do objeto: resumo e botão que abre a tabela em janela. */
function botaoTabela(ctx: CtxPainel, dono: string, itens: Record<string, unknown>[], titulo: string, plural: string, artigo: 'Os' | 'As'): HTMLElement | null {
  if (!itens.length) return h('p', { class: 'vazio' }, `Nenhum item registrado em ${titulo.toLowerCase()}.`);
  return h('div', { class: 'bloco-tabela' },
    h('h3', null, `${titulo} (${itens.length})`),
    h('p', { class: 'nota' }, `Este é o último nó do mapa. ${artigo} ${plural} abrem numa tabela, com o detalhe de ${artigo === 'As' ? 'cada uma' : 'cada um'}.`),
    h('button', { type: 'button', class: 'btn btn-tabela', on: { click: () => ctx.abrirTabela(dono) } }, `Ver ${itens.length} ${plural} em tabela`));
}

function textoObrigatoriedade(f: Record<string, unknown>): string {
  const ob = f.obrigatoriedade as { valor?: string; estado?: string } | undefined;
  return ob?.valor ? OBRIGATORIEDADE[ob.valor] ?? ob.valor : rotuloEstado(String(ob?.estado ?? 'desconhecido'));
}

function textoDefault(f: Record<string, unknown>): string {
  const df = f.default as { forma?: string; valor?: unknown; estado?: string } | undefined;
  if (df?.forma === 'valor') return String(df.valor);
  // na tabela, só a parte curta; o texto completo fica no detalhe da linha
  return df?.forma ? (FORMA_DEFAULT[df.forma] ?? df.forma).replace(/\s*\(.*\)$/, '') : rotuloEstado(String(df?.estado ?? 'desconhecido'));
}

export interface TabelaItens {
  el: HTMLElement;
  /** rola até a linha em foco, se houver */
  focar(): void;
}

/** Conteúdo da janela: tabela pesquisável dos campos ou propriedades de um dono; cada linha abre o detalhe. */
export function conteudoTabela(ctx: CtxPainel, e: Entidade, foco?: string): TabelaItens {
  const itens = arr<Record<string, unknown>>(e.campos ?? e.propriedades);
  const ehEstrutura = ctx.ind.no(e.id)?.tipo === 'estrutura_auxiliar';
  const corpo = h('tbody');
  const contagem = h('p', { class: 'nota contagem-tabela', role: 'status' });
  const filtro = h('input', { type: 'search', class: 'filtro-lista', placeholder: `Filtrar ${itens.length} itens por nome ou explicação…`, 'aria-label': 'Filtrar itens da tabela' });
  const linhas: { f: Record<string, unknown>; tr: HTMLElement; det: HTMLElement; abrir: (v: boolean) => void }[] = [];
  for (const f of itens) {
    const idDet = `det-${String(f.id).replace(/[^A-Za-z0-9_-]/g, '_')}`;
    const celDet = h('td', { colspan: '5' });
    const det = h('tr', { class: 'linha-detalhe', id: idDet, hidden: '' }, celDet);
    const botao = h('button', { type: 'button', class: 'link nome-item', 'aria-expanded': 'false', 'aria-controls': idDet }, String(f.nome));
    const abrir = (v: boolean) => {
      if (v && !celDet.childNodes.length) celDet.append(...detalheItem(ctx, f).filter(Boolean) as Node[],
        h('p', { class: 'acoes-item' }, h('button', { type: 'button', class: 'btn btn-reportar', on: { click: () => ctx.reportar(e.id, undefined, { id: String(f.id), nome: String(f.nome), estado: typeof f.estado === 'string' ? f.estado : undefined }) } }, `Reportar erro em ${String(f.nome)}`)));
      det.hidden = !v;
      botao.setAttribute('aria-expanded', String(v));
      tr.classList.toggle('aberta', v);
    };
    botao.addEventListener('click', () => abrir(det.hasAttribute('hidden')));
    const ref = f.referencia as { alvos?: string[] } | undefined;
    const tr = h('tr', { class: 'linha-item', 'data-id': String(f.id) },
      h('th', { scope: 'row' }, botao),
      h('td', { 'data-rotulo': 'Tipo' }, String(f.tipo_tecnico ?? '?'),
        f.estrutura_ref ? [' ', h('button', { type: 'button', class: 'link link-sec', on: { click: () => ctx.abrirTabela(String(f.estrutura_ref)) } }, '(abrir estrutura)')] : null,
        ref?.alvos?.length ? h('span', { class: 'nota' }, ` → ${ref.alvos.map((a) => a.replace(/^obj:/, '')).join(', ')}`) : null),
      h('td', { 'data-rotulo': 'Obrigatoriedade' }, textoObrigatoriedade(f)),
      h('td', { 'data-rotulo': 'Valor padrão' }, textoDefault(f)),
      h('td', { 'data-rotulo': 'O que é' }, f.o_que_e ? String(f.o_que_e) : h('span', { class: 'vazio' }, 'Explicação pendente.'), ' ', selo(String(f.estado))));
    corpo.append(tr, det);
    linhas.push({ f, tr, det, abrir });
  }
  const filtrar = () => {
    const q = filtro.value.trim().toLowerCase();
    let vis = 0;
    for (const l of linhas) {
      const ok = !q || String(l.f.nome).toLowerCase().includes(q) || String(l.f.o_que_e ?? '').toLowerCase().includes(q);
      l.tr.hidden = !ok;
      if (!ok) l.abrir(false);
      if (ok) vis++;
    }
    contagem.textContent = q ? `${vis} de ${itens.length} itens` : `${itens.length} itens, na ordem da documentação. Clique no nome para ver o detalhe.`;
  };
  filtro.addEventListener('input', filtrar);
  filtrar();
  const usada = arr<string>(e.usada_por);
  const el = h('div', { class: 'tabela-itens' },
    ehEstrutura ? [
      texto('O que é', e.o_que_e, { didatico: true }),
      h('p', { class: 'nota' }, 'Estrutura auxiliar do schema da Metadata API: aparece dentro de um XML, mas não é um metadata type implantável sozinho.'),
      usada.length ? h('p', null, 'Usada por: ', usada.map((u, k) => [k ? ', ' : '', h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(u) } }, ctx.rotulo(u))])) : null,
    ] : null,
    filtro, contagem,
    itens.length
      ? h('div', { class: 'rolagem-tabela' }, h('table', { class: 'tabela-campos' },
        h('thead', null, h('tr', null, ['Nome', 'Tipo', 'Obrigatoriedade', 'Valor padrão', 'O que é'].map((c) => h('th', { scope: 'col' }, c)))),
        corpo))
      : h('p', { class: 'vazio' }, 'Nenhum item registrado.'),
    coberturaEl(e));
  const alvo = foco ? linhas.find((l) => l.f.id === foco) : undefined;
  alvo?.abrir(true);
  return { el, focar: () => alvo?.tr.scrollIntoView({ block: 'start' }) };
}

/** Detalhe de um campo ou propriedade, mostrado na linha aberta da tabela. */
function detalheItem(ctx: CtxPainel, f: Record<string, unknown>): (Node | null)[] {
  const id = String(f.id);
  const ehCampo = 'propriedades_api' in f;
  const ob = f.obrigatoriedade as Afirmacao & { valor?: string } | undefined;
  const df = f.default as Afirmacao & { forma?: string; valor?: unknown } | undefined;
  const dom = f.dominio as Afirmacao & { natureza?: string; valores?: { valor: string; significado?: string }[]; lista_completa?: string; contexto?: string } | undefined;
  const disp = f.disponibilidade as Record<string, string | null> | undefined;
  const pa = f.propriedades_api as Record<string, unknown> | undefined;
  const ref = f.referencia as { alvos?: string[]; nome_relacionamento?: string } | undefined;
  return [
    texto('O que é', f.o_que_e, { didatico: true }),
    f.rotulo_didatico ? texto('Rótulo didático (não oficial)', f.rotulo_didatico) : null,
    h('dl', { class: 'kv' },
      h('dt', null, 'Nome técnico'), h('dd', null, String(f.nome)),
      h('dt', null, 'Tipo técnico'), h('dd', null, String(f.tipo_tecnico ?? '?'), f.tipo_explicado ? ` — ${String(f.tipo_explicado)}` : ''),
      f.cardinalidade ? [h('dt', null, 'Cardinalidade'), h('dd', null, valorEl(f.cardinalidade))] : null,
      f.herdada_de ? [h('dt', null, 'Herdada de'), h('dd', null, String(f.herdada_de))] : null,
      ehCampo ? [h('dt', null, 'APIs'), h('dd', null, arr<string>(f.apis).map((a) => NOME_API[a] ?? a).join(', ') || 'não informado')] : null,
      ehCampo ? [h('dt', null, 'Somente leitura'), h('dd', null, f.somente_leitura === null || f.somente_leitura === undefined ? 'desconhecido' : f.somente_leitura ? 'sim (representa/informa; não configura)' : 'não')] : null,
    ),
    afirmacao(ctx, 'Origem (padrão ou customizado)', f.origem as Afirmacao, (v) => ORIGEM[String(v)] ?? String(v)),
    afirmacao(ctx, 'Obrigatoriedade', ob ? { ...ob, valor: ob.valor ? OBRIGATORIEDADE[ob.valor] ?? ob.valor : undefined } : null),
    afirmacao(ctx, 'Valor padrão (default)', df ? { ...df, valor: df.forma ? (df.forma === 'valor' ? `${FORMA_DEFAULT.valor}: ${String(df.valor)}` : FORMA_DEFAULT[df.forma] ?? df.forma) : undefined } : null),
    dom ? dominioEl(ctx, dom) : null,
    disp ? h('p', null, h('strong', null, 'Disponibilidade: '), disp.desde_versao ? `desde ${disp.desde_versao}` : 'versão inicial não informada', disp.ate_versao ? ` · até ${disp.ate_versao}` : '', ' ', selo(disp.estado ?? undefined)) : null,
    ehCampo ? propsApi(ctx, pa) : null,
    ref?.alvos?.length ? h('div', { class: 'campo-txt' }, h('h3', null, 'Referência (lookup)'),
      h('ul', { class: 'lista-links' }, ref.alvos.map((a) => h('li', null, ctx.ind.no(a)
        ? h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(a) } }, `${ctx.rotulo(a)} (abrir objeto no mapa)`)
        : h('span', null, `${a} (objeto não catalogado)`)))),
      ref.nome_relacionamento ? h('p', null, `Nome do relacionamento: ${ref.nome_relacionamento}`) : null) : null,
    f.restricoes ? texto('Restrições', f.restricoes) : null,
    f.exemplo ? texto('Exemplo', f.exemplo, { didatico: true }) : null,
    listaTexto('Notas', arr(f.notas)),
    relacoes(ctx, id),
    secao('Fontes', true, fontesEl(ctx, arr(f.evidencias))),
    h('p', { class: 'linha-selos' }, 'Explicação: ', rotuloExplicacao(f.explicacao), ' · Estado: ', rotuloEstado(String(f.estado))),
    restantes(f, ['id', 'nome', 'tipo_tecnico', 'o_que_e', 'origem', 'obrigatoriedade', 'default', 'dominio', 'disponibilidade', 'explicacao', 'estado', 'evidencias', 'cardinalidade', 'estrutura_ref', 'herdada_de', 'notas', 'restricoes', 'rotulo_didatico', 'exemplo', 'tipo_explicado', 'apis', 'propriedades_api', 'somente_leitura', 'referencia']),
    f.estrutura_ref ? h('p', null, 'Tipo composto: ', h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirTabela(String(f.estrutura_ref)) } }, `${ctx.rotulo(String(f.estrutura_ref))} (abrir tabela)`)) : null,
  ];
}

function dominioEl(ctx: CtxPainel, d: Afirmacao & { natureza?: string; valores?: { valor: string; significado?: string }[]; lista_completa?: string; contexto?: string }): HTMLElement {
  const vals = d.valores ?? [];
  const comp = d.lista_completa === 'sim' ? 'lista completa' : d.lista_completa === 'nao' ? 'lista parcial' : vals.length ? 'não se sabe se a lista é completa' : '';
  const ul = h('ul', { class: 'lista valores' });
  const filtro = vals.length > 12 ? h('input', { type: 'search', class: 'filtro-lista', placeholder: `Filtrar ${vals.length} valores…`, 'aria-label': 'Filtrar valores possíveis' }) : null;
  const render = () => {
    limpar(ul);
    const q = filtro?.value.trim().toLowerCase() ?? '';
    for (const v of vals.filter((x) => !q || x.valor.toLowerCase().includes(q) || (x.significado ?? '').toLowerCase().includes(q))) {
      ul.append(h('li', null, h('code', null, v.valor), v.significado ? ` — ${v.significado}` : h('span', { class: 'vazio' }, ' — significado não registrado')));
    }
  };
  filtro?.addEventListener('input', render);
  render();
  return h('div', { class: `afirmacao estado-${d.estado ?? 'nenhum'}` },
    h('h3', null, 'Valores possíveis', ' ', selo(d.estado)),
    h('p', null, NATUREZA_DOMINIO[d.natureza ?? ''] ?? d.natureza ?? 'não informado', comp ? ` · ${comp}` : ''),
    d.contexto ? h('p', { class: 'nota' }, d.contexto) : null,
    filtro, vals.length ? ul : null,
    fontesEl(ctx, d.evidencias));
}

function propsApi(ctx: CtxPainel, pa?: Record<string, unknown>): HTMLElement {
  if (!pa || pa.estado !== 'verificado') {
    return h('div', { class: 'afirmacao estado-desconhecido' }, h('h3', null, 'Propriedades de API (describe)', ' ', selo(String(pa?.estado ?? 'desconhecido'))),
      h('p', { class: 'vazio' }, 'Não extraídas com segurança. Não presumir leitura/escrita, nulabilidade nem filtros.'));
  }
  return h('div', { class: 'afirmacao estado-verificado' }, h('h3', null, 'Propriedades de API (describe)', ' ', selo('verificado')),
    h('table', { class: 'tabela-props' }, h('tbody', null, PROPRIEDADES_API.map(([k, rot]) => h('tr', null, h('th', { scope: 'row' }, rot), h('td', null, pa[k] === true ? 'sim' : pa[k] === false ? 'não' : 'não informado'))))),
    fontesEl(ctx, arr(pa.evidencias)));
}

// ------------------------------------------------------------------ relações, cobertura, utilidades

function relacoes(ctx: CtxPainel, id: string, incluirCampos = false): HTMLElement | null {
  const { saindo, entrando } = ctx.ind.relacoesTecnicas(id);
  let ent = entrando;
  // para objetos: também as referências que chegam a qualquer campo do objeto e as que saem dos campos
  let sai = saindo;
  if (incluirCampos) {
    for (const f of ctx.ind.folhasPorPai.get(id) ?? []) {
      const r = ctx.ind.relacoesTecnicas(f);
      sai = [...sai, ...r.saindo];
      ent = [...ent, ...r.entrando];
    }
  }
  if (!sai.length && !ent.length) return null;
  // campos/propriedades aparecem como Objeto.Campo, para não haver ambiguidade entre objetos
  const nome = (x: string) => {
    const n = ctx.ind.no(x);
    return n?.pai && (n.tipo === 'campo_api' || n.tipo === 'propriedade_xml') ? `${ctx.rotulo(n.pai)}.${n.rotulo}` : ctx.rotulo(x);
  };
  const item = (a: { origem: string; destino: string; tipo: string; rel_id?: string; estado?: string }, outro: string, dir: string) => h('li', null,
    h('span', { class: `selo ligacao-${LIGACAO[a.tipo]?.grupo ?? ''}` }, LIGACAO[a.tipo]?.rotulo ?? a.tipo), ' ', dir, ' ',
    h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(outro) } }, nome(outro)),
    ' ', selo(a.estado),
    a.rel_id ? h('button', { type: 'button', class: 'link link-sec', on: { click: () => ctx.abrirRelacao(a.rel_id!) } }, ' (por que se relacionam?)') : null);
  return secao(`Relações técnicas (${sai.length + ent.length})`, true,
    sai.length ? h('div', null, h('h3', null, 'Deste item para outros'), h('ul', { class: 'lista' }, sai.map((a) => item(a, a.destino, `${nome(a.origem)} →`)))) : null,
    ent.length ? h('div', null, h('h3', null, 'De outros itens para este'), h('ul', { class: 'lista' }, ent.map((a) => item(a, a.origem, '←')))) : null,
    h('p', { class: 'nota' }, 'Cada relação mostra seu estado de evidência; "por que se relacionam?" abre a ficha da relação com campos, cardinalidade e fontes.'));
}

function coberturaEl(e: Entidade): HTMLElement | null {
  const c = e.cobertura as Record<string, { estado?: string; esperado?: number | null; presente?: number; nota?: string }> | undefined;
  if (!c) return null;
  const linha = (k: string, rot: string) => {
    const x = c[k];
    if (!x) return null;
    return h('li', null, h('strong', null, `${rot}: `), x.estado ?? '?',
      x.presente !== undefined ? ` · ${x.presente} presente${x.presente === 1 ? '' : 's'}` : '',
      x.esperado !== undefined ? ` de ${x.esperado ?? 'universo não comprovado'}` : '',
      x.nota ? h('p', { class: 'nota' }, x.nota) : null);
  };
  return secao('Cobertura desta ficha', false, h('ul', { class: 'lista' }, linha('estrutural', 'Estrutural (itens listados)'), linha('explicativa', 'Explicativa (itens explicados)'), linha('mapeamento', 'Mapeamento XML ↔ API')));
}

function listaLinks(ctx: CtxPainel, titulo: string, ids: string[]): HTMLElement | null {
  if (!ids.length) return null;
  return h('div', { class: 'campo-txt' }, h('h3', null, titulo), h('ul', { class: 'lista-links' }, ids.map((i) => h('li', null, h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(i) } }, ctx.rotulo(i))))));
}

// ------------------------------------------------------------------ painel de relação (aresta)

export async function renderizarAresta(ctx: CtxPainel, alvo: HTMLElement, a: ArestaClicada): Promise<void> {
  const minha = ++geracao;
  limpar(alvo);
  const idDe = (chave: string) => chave.split('>').pop()!;
  const o = idDe(a.origem), d = idDe(a.destino);
  const lig = LIGACAO[a.ligacao];
  const cab = h('header', { class: 'cab-painel' },
    h('p', { class: 'tipo-no' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '↔'), a.tecnica ? 'Relação técnica' : 'Ligação de navegação'),
    h('h2', { id: 'titulo-painel', tabindex: -1 }, lig?.rotulo ?? a.ligacao),
    h('p', { class: 'migalhas' },
      h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho(a.origem.split('>')) } }, ctx.rotulo(o)), ' → ',
      h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrirCaminho(a.destino.split('>')) } }, ctx.rotulo(d))));
  alvo.append(cab);
  alvo.append(h('p', null, lig?.explicacao ?? ''));
  if (!a.tecnica) {
    alvo.append(h('p', { class: 'nota' }, 'Ligação da hierarquia didática do mapa: organiza a navegação e não afirma relação entre registros.'));
    if (a.motivo) alvo.append(texto('Motivo de aparecer também neste tema', a.motivo)!);
    if (a.papel) alvo.append(texto('Papel da representação', a.papel, { didatico: true })!);
    ajustarNiveisDeTitulo(alvo);
    return;
  }
  if (a.relId) {
    alvo.append(h('p', { class: 'carregando' }, 'Carregando ficha da relação…'));
    try {
      const r = await ctx.entidades.obter(a.relId);
      if (minha !== geracao) return;
      alvo.lastChild?.remove();
      alvo.append(...corpoRelacao(ctx, r).filter(Boolean) as Node[]);
      ajustarNiveisDeTitulo(alvo);
    } catch (err) {
      if (minha !== geracao) return;
      alvo.append(h('p', { class: 'erro' }, `Não foi possível carregar a relação: ${String(err)}`));
    }
  }
}

export async function renderizarRelacaoPorId(ctx: CtxPainel, alvo: HTMLElement, relId: string): Promise<void> {
  const minha = ++geracao;
  limpar(alvo);
  alvo.append(h('p', { class: 'carregando' }, 'Carregando ficha da relação…'));
  const r = await ctx.entidades.obter(relId);
  if (minha !== geracao) return;
  limpar(alvo);
  alvo.append(h('header', { class: 'cab-painel' },
    h('p', { class: 'tipo-no' }, h('span', { class: 'ico', 'aria-hidden': 'true' }, '↔'), 'Relação técnica'),
    h('h2', { id: 'titulo-painel', tabindex: -1 }, LIGACAO[String(r.tipo)]?.rotulo ?? String(r.tipo))));
  alvo.append(...corpoRelacao(ctx, r).filter(Boolean) as Node[]);
  ajustarNiveisDeTitulo(alvo);
}

function corpoRelacao(ctx: CtxPainel, r: Entidade): (Node | null)[] {
  const o = r.origem as { entidade: string; campo?: string };
  const d = r.destino as { entidade: string; campo?: string };
  const pt = (x: { entidade: string; campo?: string }) => {
    const alvoId = x.campo ? `${x.entidade}.${x.campo}` : x.entidade;
    return h('button', { type: 'button', class: 'link', on: { click: () => ctx.abrir(ctx.ind.no(alvoId) ? alvoId : x.entidade) } }, x.campo ? `${ctx.rotulo(x.entidade)}.${x.campo}` : ctx.rotulo(x.entidade));
  };
  return [
    h('dl', { class: 'kv' },
      h('dt', null, 'Origem'), h('dd', null, pt(o)),
      h('dt', null, 'Destino'), h('dd', null, pt(d)),
      h('dt', null, 'Tipo'), h('dd', null, LIGACAO[String(r.tipo)]?.rotulo ?? String(r.tipo)),
      r.natureza_correspondencia ? [h('dt', null, 'Natureza da correspondência'), h('dd', null, String(r.natureza_correspondencia))] : null,
      h('dt', null, 'Estado'), h('dd', null, selo(String(r.estado)))),
    texto('Por que se relacionam', r.explicacao, { didatico: true }),
    r.cardinalidade_registros ? afirmacao(ctx, 'Cardinalidade entre registros', r.cardinalidade_registros as Afirmacao) : h('p', { class: 'vazio' }, 'Cardinalidade entre registros não registrada.'),
    r.condicao ? texto('Condição', r.condicao) : null,
    h('p', { class: 'nota' }, 'Quantidade de representações técnicas não é cardinalidade entre registros. Campos opcionais não estão necessariamente preenchidos em todo registro.'),
    secao('Fontes', true, fontesEl(ctx, arr(r.evidencias))),
    restantes(r, ['id', 'tipo', 'origem', 'destino', 'explicacao', 'estado', 'evidencias', 'cardinalidade_registros', 'condicao', 'natureza_correspondencia']),
  ];
}

export { TIPOS_OBJETO };

const ROTULO_EXPLICACAO: Record<string, string> = {
  explicada: 'explicada',
  pendente: 'pendente',
  nao_encontrada: 'descrição oficial não encontrada',
};

function rotuloExplicacao(v: unknown): string {
  const k = String(v ?? '?');
  return ROTULO_EXPLICACAO[k] ?? k;
}
