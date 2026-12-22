import { Router } from "express";
import { container } from "tsyringe";
import { authMiddleware } from "../middleware/authMiddleware";
import { contaTvMiddleware } from "../middleware/contaTvMiddleware";
import { contaTvCadastroRateLimit } from "../middleware/contaTvCadastroRateLimit";
import { contaTvLoginRateLimit, contaTvTentativasCadastroRateLimit } from "../middleware/contaTvTentativasRateLimit";
import ContaTvController from "../controllers/ContaTv.controller";
import MercadoPagoWebhookController from "../controllers/MercadoPagoWebhook.controller";

const contaTvRoute = Router();
const contaTvController = container.resolve(ContaTvController);
const mercadoPagoWebhookController = container.resolve(MercadoPagoWebhookController);

contaTvRoute.post('/cadastro', contaTvTentativasCadastroRateLimit, contaTvCadastroRateLimit, contaTvController.Cadastrar.bind(contaTvController));
contaTvRoute.post('/login', contaTvLoginRateLimit, contaTvController.Login.bind(contaTvController));
contaTvRoute.get('/me', authMiddleware, contaTvMiddleware, contaTvController.Me.bind(contaTvController));
contaTvRoute.delete('/me', authMiddleware, contaTvMiddleware, contaTvController.ExcluirMinha.bind(contaTvController));

// Pública (sem auth) — o Mercado Pago chama esse endpoint direto, sem token
// nosso. A confirmação real do pagamento é sempre reconsultada na API do MP
// dentro do controller, nunca confiada a partir do corpo recebido aqui.
contaTvRoute.post('/webhook/mercadopago', mercadoPagoWebhookController.Receber.bind(mercadoPagoWebhookController));

export default contaTvRoute;
