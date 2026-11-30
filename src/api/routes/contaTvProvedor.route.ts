import { Router } from "express";
import { container } from "tsyringe";
import { authMiddleware } from "../middleware/authMiddleware";
import ContaTvController from "../controllers/ContaTv.controller";

const contaTvProvedorRoute = Router();
const contaTvController = container.resolve(ContaTvController);

// Só authMiddleware (sem adminMiddleware) — mesmo padrão de
// /painel/provedor/tv-ativacoes: quem chama é o próprio provedor logado no
// painel, e o controller escopa pelo codigoProvedor da sessão dele.
contaTvProvedorRoute.get('/', authMiddleware, contaTvController.ListarMeusClientes.bind(contaTvController));

export default contaTvProvedorRoute;
