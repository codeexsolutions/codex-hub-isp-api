import { inject, injectable } from "tsyringe";
import { Request, Response } from "express";
import MercadoPagoService from "../../infrastructure/apis/MercadoPagoService";
import IContaTvServices from "../../application/interfaces/IContaTvServices";

@injectable()
export default class MercadoPagoWebhookController {

    private readonly _mercadoPagoService: MercadoPagoService;
    private readonly _contaTvService: IContaTvServices;

    constructor(
        @inject(MercadoPagoService) mercadoPagoService: MercadoPagoService,
        @inject("IContaTvServices") contaTvService: IContaTvServices,
    ) {
        this._mercadoPagoService = mercadoPagoService;
        this._contaTvService = contaTvService;
    }

    // Mercado Pago notifica por aqui tanto eventos de "payment" quanto
    // outros tipos (merchant_order, etc.) que não nos interessam. O id do
    // pagamento chega tanto via querystring (formato antigo) quanto no
    // corpo (IPN v2) — nunca confiamos no status/external_reference vindos
    // do próprio payload (poderia ser forjado): sempre reconsultamos o
    // pagamento direto na API do MP antes de decidir algo.
    //
    // Sempre responde 200 quando processou sem erro de infraestrutura —
    // mesmo que o pagamento ainda não esteja aprovado — senão o Mercado
    // Pago fica reenviando a notificação indefinidamente.
    async Receber(req: Request, res: Response) {
        const tipo = (req.query.type as string) || req.body?.type;
        const paymentId = (req.query["data.id"] as string) || req.body?.data?.id;

        if (tipo !== "payment" || !paymentId)
            return res.sendStatus(200);

        try {
            const pagamento = await this._mercadoPagoService.ObterPagamento(String(paymentId));

            if (pagamento.status === "approved" && pagamento.externalReference) {
                const contaId = Number.parseInt(pagamento.externalReference);
                if (Number.isFinite(contaId))
                    await this._contaTvService.ConfirmarPagamento(contaId, pagamento.dias ?? 0);
            }

            return res.sendStatus(200);
        } catch (error) {
            console.error("Erro ao processar webhook Mercado Pago:", error);
            return res.sendStatus(200);
        }
    }
}
