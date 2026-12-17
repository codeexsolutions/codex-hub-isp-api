import { Router } from "express";
import { container } from "tsyringe";
import { authMiddleware } from "../middleware/authMiddleware";
import { adminMiddleware } from "../middleware/adminMiddleware";
import ContaTvController from "../controllers/ContaTv.controller";

const contaTvAdminRoute = Router();
const contaTvController = container.resolve(ContaTvController);

contaTvAdminRoute.get('/', authMiddleware, adminMiddleware, contaTvController.Listar.bind(contaTvController));
contaTvAdminRoute.post('/', authMiddleware, adminMiddleware, contaTvController.CadastrarManual.bind(contaTvController));
contaTvAdminRoute.patch('/:id/provedor', authMiddleware, adminMiddleware, contaTvController.DefinirProvedor.bind(contaTvController));
contaTvAdminRoute.get('/resumo-por-provedor', authMiddleware, adminMiddleware, contaTvController.ResumoPorProvedor.bind(contaTvController));
contaTvAdminRoute.post('/sincronizar-vencimentos', authMiddleware, adminMiddleware, contaTvController.SincronizarVencimentos.bind(contaTvController));
contaTvAdminRoute.patch('/:id/status', authMiddleware, adminMiddleware, contaTvController.DefinirStatusPagamento.bind(contaTvController));
contaTvAdminRoute.patch('/:id/iptv', authMiddleware, adminMiddleware, contaTvController.DefinirIptv.bind(contaTvController));
contaTvAdminRoute.post('/:id/gerar-cobranca', authMiddleware, adminMiddleware, contaTvController.GerarCobranca.bind(contaTvController));
contaTvAdminRoute.get('/nao-lidos/contar', authMiddleware, adminMiddleware, contaTvController.ContarNaoNotificadas.bind(contaTvController));
contaTvAdminRoute.patch('/:id/marcar-lido', authMiddleware, adminMiddleware, contaTvController.MarcarNotificada.bind(contaTvController));
contaTvAdminRoute.delete('/:id', authMiddleware, adminMiddleware, contaTvController.Excluir.bind(contaTvController));

export default contaTvAdminRoute;
