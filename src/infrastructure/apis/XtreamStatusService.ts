import { injectable } from "tsyringe";

function normalizarServidor(url: string): string {
    let s = (url || "").trim();
    if (!s) return s;
    if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
    return s.replace(/\/+$/, "");
}

export type StatusXtream = {
    vencimento: Date;
    // Status cru do Xtream (Active/Expired/Banned/Disabled) — só diz se a
    // lista está habilitada no servidor, não distingue teste de pago (isso
    // quem decide é a data do vencimento).
    status: string;
};

// "invalido" = o servidor respondeu e recusou o login (usuário/senha errados
// ou excluído da revenda) — sinal confiável de que a conta não existe mais.
// null = não deu pra saber (timeout, servidor fora do ar, resposta
// malformada) — nesse caso é melhor não mexer no status, pra não marcar como
// inválida uma conta só porque o servidor estava instável no momento.
export type ResultadoConsultaXtream = StatusXtream | "invalido" | null;

// A Deyler não avisa quando um cliente renova (sem API/webhook documentado,
// e a página de checkout que exporia isso é bloqueada por Cloudflare pro
// nosso backend — ver DeylerCheckoutStatusService, removido por não
// funcionar). A fonte real é o próprio servidor Xtream: toda lista devolve
// o vencimento atual (exp_date) e o status no login — reflete qualquer
// renovação/bloqueio na hora, direto do provedor, sem depender de ninguém
// nos avisar.
@injectable()
export default class XtreamStatusService {

    async ConsultarStatus(dns: string, usuario: string, senha: string): Promise<ResultadoConsultaXtream> {
        const base = normalizarServidor(dns);
        if (!base || !usuario || !senha) return null;

        const url = `${base}/player_api.php?username=${encodeURIComponent(usuario)}&password=${encodeURIComponent(senha)}`;

        try {
            const response = await fetch(url, { headers: { Connection: "close" }, signal: AbortSignal.timeout(20000) });
            if (!response.ok) return null;

            // Um Xtream saudável sempre devolve JSON aqui, mesmo pra login
            // inválido (user_info.auth: 0). Quando o usuário/senha não existe
            // mais na revenda, o XUI.one responde com uma página HTML de erro
            // ("INVALID_CREDENTIALS") em vez de JSON — isso também conta como
            // login inválido, não como instabilidade do servidor.
            const json: any = await response.json().catch(() => null);
            if (!json) return "invalido";
            const info = json?.user_info;
            if (!info) return "invalido";
            if (Number(info.auth) !== 1 || !info.exp_date) return "invalido";

            const timestamp = Number(info.exp_date);
            if (!Number.isFinite(timestamp)) return "invalido";

            return { vencimento: new Date(timestamp * 1000), status: String(info.status ?? "") };
        } catch {
            return null;
        }
    }
}
