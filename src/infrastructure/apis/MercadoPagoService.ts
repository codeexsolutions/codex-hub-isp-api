import { injectable } from "tsyringe";

export type CobrancaMercadoPago = {
    linkPagamento: string;
    preferenceId: string;
};

export type PagamentoMercadoPago = {
    status: string;
    externalReference: string | null;
    dias: number | null;
};

// Planos de renovação — mesmos valores já praticados hoje pelo cliente na
// área da Deyler (30 dias R$25 / 90 dias R$75). Se precisar mudar preço ou
// adicionar plano, só mexer aqui.
export const PLANOS_RENOVACAO: Record<string, { dias: number; valor: number; titulo: string }> = {
    "30": { dias: 30, valor: 25, titulo: "Assinatura Synk TV - 30 dias" },
    "90": { dias: 90, valor: 75, titulo: "Assinatura Synk TV - 90 dias" },
};

// Checkout Pro via API HTTP direta (sem SDK) — mesmo estilo do
// DeylerTrialService. Diferente do link que a área da Deyler gera pro
// cliente (que não carrega nenhuma referência de quem pagou — confirmado
// via payment real: external_reference e metadata vêm vazios, impossível
// casar com um cliente), aqui a preferência SEMPRE leva:
//   - external_reference = id da conta_tv (quem pagou)
//   - metadata.dias = duração do plano comprado (quanto estender o vencimento)
// A confirmação de pagamento nunca é lida do corpo do webhook (poderia ser
// forjada) — sempre reconsultada aqui via ObterPagamento.
@injectable()
export default class MercadoPagoService {

    private token(): string {
        const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
        if (!token)
            throw new Error("MERCADOPAGO_ACCESS_TOKEN não configurado.");
        return token;
    }

    async CriarCobranca(externalReference: string, plano: string): Promise<CobrancaMercadoPago> {
        const definicaoPlano = PLANOS_RENOVACAO[plano];
        if (!definicaoPlano)
            throw new Error(`Plano de renovação inválido: ${plano}.`);

        const notificationUrl = process.env.MERCADOPAGO_WEBHOOK_URL;
        if (!notificationUrl)
            throw new Error("MERCADOPAGO_WEBHOOK_URL não configurado.");

        const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${this.token()}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                items: [{ title: definicaoPlano.titulo, quantity: 1, unit_price: definicaoPlano.valor, currency_id: "BRL" }],
                external_reference: externalReference,
                metadata: { dias: definicaoPlano.dias },
                notification_url: notificationUrl,
            }),
        });

        if (!response.ok)
            throw new Error(`Falha ao criar cobrança no Mercado Pago (HTTP ${response.status}).`);

        const json: any = await response.json();
        if (!json?.init_point)
            throw new Error("Resposta inesperada do Mercado Pago — faltou init_point.");

        return { linkPagamento: json.init_point, preferenceId: json.id };
    }

    async ObterPagamento(paymentId: string): Promise<PagamentoMercadoPago> {
        const response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
            headers: { "Authorization": `Bearer ${this.token()}` },
        });

        if (!response.ok)
            throw new Error(`Falha ao consultar pagamento no Mercado Pago (HTTP ${response.status}).`);

        const json: any = await response.json();
        const dias = Number.parseInt(json.metadata?.dias);

        return {
            status: json.status,
            externalReference: json.external_reference ?? null,
            dias: Number.isFinite(dias) ? dias : null,
        };
    }
}
