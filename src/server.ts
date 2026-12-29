import "reflect-metadata";
import "dotenv/config";

import "./api/container/container";

import { container } from "tsyringe";
import routes from "./api/routes";
import app from "./app";
import IPainelServices from "./application/interfaces/IPainelService";
import INotificacaoFaturaServices from "./application/interfaces/INotificacaoFaturaServices";
import IContaTvServices from "./application/interfaces/IContaTvServices";
import { errorHandler } from "./api/middleware/errorHandler";
import { criarServidorSalas } from "./salas/servidorSalas";
import { limparCacheVideoAntigo } from "./api/controllers/capasGuardadas";

app.get('/hub-api-isp', (req, res) => res.json({"message":"Check"}))
app.use('/v1', routes)
app.use(errorHandler)


const PORT = process.env.PORT || 3010;

const servidorHttp = app.listen(PORT, () => {
    console.log(`Servidor iniciado na porta ${PORT}`);
});

// Salas "assistir junto" do Synk TV (WebSocket no mesmo servidor/porta).
criarServidorSalas(servidorHttp);

// Varredura periódica de faturamento: gera a fatura do mês pra quem ainda não tem e
// inativa provedor com 7+ dias de atraso — roda de tempos em tempos pra não depender
// de alguém abrir a tela de faturamento naquele dia.
setInterval(() => {
    const painelServices = container.resolve<IPainelServices>("IPainelServices");
    painelServices.VerificarInadimplenciaTodos().catch((error) => {
        console.error("Erro na varredura de inadimplência:", error);
    });
}, 6 * 60 * 60 * 1000);

// Varredura periódica de faturas do cliente (ISP): notifica por push quando a fatura
// está a 3 dias do vencimento, no dia do vencimento e 1 dia após vencer — roda de
// tempos em tempos, sem depender do cliente abrir o app naquele dia.
setInterval(() => {
    const notificacaoFaturaServices = container.resolve<INotificacaoFaturaServices>("INotificacaoFaturaServices");
    notificacaoFaturaServices.VerificarFaturasTodos().catch((error) => {
        console.error("Erro na varredura de notificação de faturas:", error);
    });
}, 6 * 60 * 60 * 1000);

// Varredura periódica dos clientes synk-tv: consulta o próprio servidor
// Xtream (exp_date do player_api.php, fonte real — ver XtreamStatusService)
// só das contas perto de vencer (≤1 dia, ou sem vencimento salvo — caso do
// teste de 3h) e atualiza o vencimento/status "pago" sozinho se a lista
// foi renovada. Contas recém-pagas por 30 dias não são batidas de novo até
// se aproximarem do vencimento.
setInterval(() => {
    const contaTvServices = container.resolve<IContaTvServices>("IContaTvServices");
    contaTvServices.SincronizarVencimentosComLista().catch((error) => {
        console.error("Erro na varredura de vencimentos (synk-tv):", error);
    });
}, 60 * 60 * 1000);

// Varredura periódica de comissão do parceiro: gera a fatura do mês fechado
// (Synk + provedor) pra quem teve venda validada e ainda não tem fatura —
// roda de tempos em tempos, sem depender do parceiro abrir a tela naquele dia.
setInterval(() => {
    const painelServices = container.resolve<IPainelServices>("IPainelServices");
    painelServices.GarantirFaturasComissaoTodos().catch((error) => {
        console.error("Erro na varredura de comissão do parceiro:", error);
    });
}, 6 * 60 * 60 * 1000);

// Limpeza periódica do cache de vídeo no Supabase Storage (capas-video/ e
// trechos-video/): apaga o que ninguém acessa há 30+ dias, pra o bucket não
// crescer pra sempre com preview de filme/série que já saiu do catálogo ou
// não é mais assistido — roda sozinha, sem depender de ação manual.
// Roda uma vez já na subida: como é só setInterval, cada redeploy do Railway
// reiniciava a contagem das 24h e, com deploys mais frequentes que isso,
// a limpeza nunca chegava a rodar de fato.
limparCacheVideoAntigo().catch((error) => {
    console.error("Erro na limpeza do cache de vídeo:", error);
});
setInterval(() => {
    limparCacheVideoAntigo().catch((error) => {
        console.error("Erro na limpeza do cache de vídeo:", error);
    });
}, 24 * 60 * 60 * 1000);