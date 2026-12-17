import { injectable } from "tsyringe";

function normalizarServidor(url: string): string {
    let s = (url || "").trim();
    if (!s) return s;
    if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
    return s.replace(/\/+$/, "");
}

// A Deyler não avisa quando um cliente renova (sem API/webhook documentado,
// e a página de checkout que exporia isso é bloqueada por Cloudflare pro
// nosso backend — ver DeylerCheckoutStatusService, removido por não
// funcionar). A fonte real é o próprio servidor Xtream: toda lista devolve
// o vencimento atual (exp_date) no login — reflete qualquer renovação na
// hora, direto do provedor, sem depender de ninguém nos avisar.
@injectable()
export default class XtreamStatusService {

    async ConsultarVencimento(dns: string, usuario: string, senha: string): Promise<Date | null> {
        const base = normalizarServidor(dns);
        if (!base || !usuario || !senha) return null;

        const url = `${base}/player_api.php?username=${encodeURIComponent(usuario)}&password=${encodeURIComponent(senha)}`;

        try {
            const response = await fetch(url, { headers: { Connection: "close" }, signal: AbortSignal.timeout(20000) });
            if (!response.ok) return null;

            const json: any = await response.json().catch(() => null);
            const info = json?.user_info;
            if (!info || Number(info.auth) !== 1 || !info.exp_date) return null;

            const timestamp = Number(info.exp_date);
            return Number.isFinite(timestamp) ? new Date(timestamp * 1000) : null;
        } catch {
            return null;
        }
    }
}
