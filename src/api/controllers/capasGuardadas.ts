import { createHash } from "crypto";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Capas/quadros de vídeo GUARDADOS DE VEZ no Supabase Storage (o cache em
// memória some a cada reinício/deploy do Railway). A chave é o VÍDEO no
// painel — servidor + tipo + número (sem usuário/senha da URL) — então a
// foto tirada uma vez serve pra todo mundo, pra sempre:
//   capas-video/<hash do vídeo>-<p50 | s1234>.jpg
// Pedido seguinte = redirect pra URL pública (CDN), sem ffmpeg nem IPTV.

const BUCKET = "provedores";
const PASTA = "capas-video";

let cliente: SupabaseClient | null = null;
function storage(): SupabaseClient | null {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
    if (!cliente) cliente = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    return cliente;
}

// "http://servidor:80/movie/USUARIO/SENHA/12345.mp4" → "servidor:80|movie|12345"
function idDoVideo(url: string): string {
    const m = /^https?:\/\/([^/]+)\/(movie|series|live)\/[^/]+\/[^/]+\/(\d+)/i.exec(url);
    return m ? `${m[1].toLowerCase()}|${m[2].toLowerCase()}|${m[3]}` : url;
}

// só vídeos de filme/série do painel (nada de URL qualquer)
export function ehVideoDoPainel(url: string): boolean {
    return /^https?:\/\/[^/]+\/(movie|series)\/[^/]+\/[^/]+\/\d+/i.test(url);
}

const hashDoVideo = (url: string) => createHash("sha1").update(idDoVideo(url)).digest("hex").slice(0, 24);

function caminho(url: string, variante: string): string {
    return `${PASTA}/${hashDoVideo(url)}-${variante}.jpg`;
}

function urlPublica(path: string): string | null {
    const sb = storage();
    return sb ? sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null;
}

// existe? (lembra: as que existem pra sempre; as que faltam por 10 min)
const conhecidas = new Map<string, { existe: boolean; em: number }>();
const VALIDADE_FALTA_MS = 10 * 60 * 1000;

export async function capaGuardada(url: string, variante: string): Promise<string | null> {
    return existeGuardado(caminho(url, variante));
}

async function existeGuardado(path: string): Promise<string | null> {
    const pub = urlPublica(path);
    if (!pub) return null;
    const k = conhecidas.get(path);
    if (k && (k.existe || Date.now() - k.em < VALIDADE_FALTA_MS)) return k.existe ? pub : null;
    const existe = await fetch(pub, { method: "HEAD", signal: AbortSignal.timeout(4000) })
        .then((r) => r.ok)
        .catch(() => false);
    conhecidas.set(path, { existe, em: Date.now() });
    if (conhecidas.size > 20000) {
        const velha = conhecidas.keys().next().value;
        if (velha !== undefined) conhecidas.delete(velha);
    }
    return existe ? pub : null;
}

// Guarda (em segundo plano — a resposta não espera o upload).
export function guardarCapa(url: string, variante: string, jpg: Buffer): void {
    subir(caminho(url, variante), jpg, "image/jpeg").catch(() => {});
}

function subir(path: string, arquivo: Buffer, tipo: string): Promise<boolean> {
    const sb = storage();
    if (!sb) return Promise.resolve(false);
    return sb.storage
        .from(BUCKET)
        .upload(path, arquivo, { contentType: tipo, upsert: true, cacheControl: "31536000" })
        .then(({ error }) => {
            if (error) return false;
            conhecidas.set(path, { existe: true, em: Date.now() });
            return true;
        });
}

// ---------------------------------------------------------------------------
// TRECHO da prévia (o "trailer" de ~45s cortado do próprio vídeo), guardado de
// vez como MP4: trechos-video/<hash do vídeo>.mp4. Série usa o 1º episódio
// (é ele que a prévia toca), então a chave continua sendo o vídeo.
// ---------------------------------------------------------------------------
const PASTA_TRECHOS = "trechos-video";
const caminhoTrecho = (url: string) => `${PASTA_TRECHOS}/${hashDoVideo(url)}.mp4`;

export function trechoGuardado(url: string): Promise<string | null> {
    return existeGuardado(caminhoTrecho(url));
}

export function guardarTrecho(url: string, mp4: Buffer): Promise<boolean> {
    return subir(caminhoTrecho(url), mp4, "video/mp4").catch(() => false);
}

// Sobe um arquivo qualquer e devolve a URL pública (CDN) — null se não deu.
export async function subirArquivo(path: string, arquivo: Buffer, tipo: string): Promise<string | null> {
    const ok = await subir(path, arquivo, tipo).catch(() => false);
    return ok ? urlPublica(path) : null;
}

// Existe no Storage? Devolve a URL pública (lembra o resultado como as capas).
export function arquivoGuardado(path: string): Promise<string | null> {
    return existeGuardado(path);
}

// ---------------------------------------------------------------------------
// Limpeza automática do cache de vídeo/imagem no Storage — sem isso o bucket
// só cresce pra sempre, porque guardarCapa/guardarTrecho/guardar (capas do
// TMDB) nunca apagam nada. Usa o last_accessed_at que o próprio Supabase
// Storage mantém (atualizado a cada download/HEAD) pra decidir o que ninguém
// mais assiste; cai pra updated_at/created_at se o arquivo nunca foi acessado
// de novo desde que subiu. Roda sozinha (ver server.ts), de tempos em tempos.
//
// capas-tmdb/ tem uma subpasta por título (capas-tmdb/<tmdbId>/...), por isso
// a listagem é recursiva (um nível). É seguro apagar aqui: se a capa sumir,
// o app (MediaCard.tsx) já trata o 404 com onError e cai pro pôster padrão
// do painel — não fica quebrado, só perde o fundo bonito daquele título até
// alguém assistir de novo e a ficha ser regravada.
//
// imagens/ (pôster do painel/capa de adulto/logo de canal) FICA DE FORA
// de propósito: o app confia nela pra sempre via localStorage no aparelho
// do cliente (packages/core/src/api/imagem.ts), sem nenhum onError — apagar
// aqui deixaria imagem quebrada até o localStorage descartar a entrada por
// LRU. Só entra nessa limpeza se isso for corrigido no app primeiro.
// ---------------------------------------------------------------------------
const DIAS_VALIDADE_CACHE_VIDEO = 30;
// 7 dias mesmo (não 30): medido direto no bucket, ~88% das capas já ficam sem
// acesso novo depois de só 1 semana — a galera não costuma revisitar o mesmo
// título. Com 30 dias o storage só estabiliza "num patamar alto"; com 7 dias
// a primeira limpeza já deve liberar a maior parte do 1,6GB acumulado.
const DIAS_VALIDADE_CACHE_TMDB = 7;
const TAMANHO_PAGINA_LISTAGEM = 1000;
const TAMANHO_LOTE_REMOCAO = 500;

async function listarArquivosDaPasta(sb: SupabaseClient, pasta: string, recursivo = false): Promise<{ caminho: string; referenciaMs: number }[]> {
    const arquivos: { caminho: string; referenciaMs: number }[] = [];
    let offset = 0;
    for (;;) {
        const { data, error } = await sb.storage.from(BUCKET).list(pasta, { limit: TAMANHO_PAGINA_LISTAGEM, offset });
        if (error || !data || data.length === 0) break;
        for (const item of data) {
            const caminhoItem = `${pasta}/${item.name}`;
            if (recursivo && item.id == null) {
                // subpasta (ex: capas-tmdb/<tmdbId>) — desce mais um nível
                arquivos.push(...(await listarArquivosDaPasta(sb, caminhoItem, recursivo)));
                continue;
            }
            const referencia = (item as any).last_accessed_at ?? item.updated_at ?? item.created_at;
            arquivos.push({ caminho: caminhoItem, referenciaMs: referencia ? new Date(referencia).getTime() : 0 });
        }
        if (data.length < TAMANHO_PAGINA_LISTAGEM) break;
        offset += TAMANHO_PAGINA_LISTAGEM;
    }
    return arquivos;
}

export async function limparCacheVideoAntigo(): Promise<{ removidos: number }> {
    const sb = storage();
    if (!sb) return { removidos: 0 };

    let removidos = 0;

    const pastas = [
        { pasta: PASTA, dias: DIAS_VALIDADE_CACHE_VIDEO, recursivo: false },
        { pasta: PASTA_TRECHOS, dias: DIAS_VALIDADE_CACHE_VIDEO, recursivo: false },
        { pasta: "capas-tmdb", dias: DIAS_VALIDADE_CACHE_TMDB, recursivo: true },
    ];

    for (const { pasta, dias, recursivo } of pastas) {
        const corte = Date.now() - dias * 24 * 60 * 60 * 1000;
        const arquivos = await listarArquivosDaPasta(sb, pasta, recursivo);
        const antigos = arquivos.filter((a) => a.referenciaMs < corte).map((a) => a.caminho);

        for (let i = 0; i < antigos.length; i += TAMANHO_LOTE_REMOCAO) {
            const lote = antigos.slice(i, i + TAMANHO_LOTE_REMOCAO);
            const { error } = await sb.storage.from(BUCKET).remove(lote);
            if (error) continue;
            for (const caminho of lote) conhecidas.delete(caminho);
            removidos += lote.length;
        }
    }

    return { removidos };
}
