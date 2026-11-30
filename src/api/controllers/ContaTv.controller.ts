import { inject, injectable } from "tsyringe";
import { Request, Response } from "express";
import { AuthRequest } from "../middleware/IAuthRequest";
import IContaTvServices from "../../application/interfaces/IContaTvServices";

// Monta o objeto de credenciais IPTV que o app salva de forma transparente
// (nunca expõe senha_hash nem id interno de pagamento sensível).
function paraResposta(resultado: { token: string; conta: any }) {
    const { token, conta } = resultado;
    return {
        token,
        iptv: { usuario: conta.iptv_usuario, senha: conta.iptv_senha, dns: conta.iptv_dns },
        vencimento: conta.iptv_vencimento,
        statusPagamento: conta.status_pagamento,
        linkPagamento: conta.link_pagamento,
        codigoProvedor: conta.codigo_provedor_fk ? String(conta.codigo_provedor_fk) : null,
    };
}

@injectable()
export default class ContaTvController {

    private readonly _contaTvService: IContaTvServices;

    constructor(@inject("IContaTvServices") contaTvService: IContaTvServices) {
        this._contaTvService = contaTvService;
    }

    async Cadastrar(req: Request, res: Response) {
        const { nome, email, senha, codigoProvedor } = req.body || {};

        try {
            const resultado = await this._contaTvService.Cadastrar(nome, email, senha, codigoProvedor);
            return res.status(201).json({ data: paraResposta(resultado) });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async Login(req: Request, res: Response) {
        const { email, senha } = req.body || {};

        try {
            const resultado = await this._contaTvService.Login(email, senha);
            return res.json({ data: paraResposta(resultado) });
        } catch (error: any) {
            return res.status(401).json({ message: error.message });
        }
    }

    async Me(req: AuthRequest, res: Response) {
        const contaId = Number.parseInt(req.usuario?.contaTvId as string);

        try {
            const conta = await this._contaTvService.ObterMinhaConta(contaId);
            return res.json({
                data: {
                    iptv: { usuario: conta.iptv_usuario, senha: conta.iptv_senha, dns: conta.iptv_dns },
                    vencimento: conta.iptv_vencimento,
                    statusPagamento: conta.status_pagamento,
                    linkPagamento: conta.link_pagamento,
                    codigoProvedor: conta.codigo_provedor_fk ? String(conta.codigo_provedor_fk) : null,
                },
            });
        } catch (error: any) {
            return res.status(404).json({ message: error.message });
        }
    }

    // --- Admin (painel) ---

    async Listar(req: Request, res: Response) {
        const contas = await this._contaTvService.Listar();
        return res.json({ data: contas.map(({ senha_hash, ...resto }) => resto) });
    }

    async DefinirStatusPagamento(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { status } = req.body || {};

        try {
            const conta = await this._contaTvService.DefinirStatusPagamento(id, status);
            return res.json({ data: conta });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async DefinirIptv(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { usuario, senha, dns, vencimento } = req.body || {};

        try {
            const conta = await this._contaTvService.DefinirIptv(id, usuario, senha, dns, vencimento ?? null);
            return res.json({ data: conta });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async ContarNaoNotificadas(req: Request, res: Response) {
        const total = await this._contaTvService.ContarNaoNotificadas();
        return res.json({ data: { total } });
    }

    async MarcarNotificada(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        await this._contaTvService.MarcarNotificada(id);
        return res.json({ data: { ok: true } });
    }

    async Excluir(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);

        try {
            await this._contaTvService.Excluir(id);
            return res.json({ data: { ok: true } });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    // Volume de clientes gerados por provedor — base pra cobrar o provedor
    // pelo uso do app (substitui a cobrança por chave de ativação manual).
    async ResumoPorProvedor(req: Request, res: Response) {
        const resumo = await this._contaTvService.ResumoPorProvedor();
        return res.json({ data: resumo });
    }

    // --- Painel do provedor (ISP) ---

    // Reflexo só-leitura, escopado pelo próprio código do provedor logado —
    // nome, usuário/senha e vencimento do IPTV de quem criou conta com o
    // código dele, pra ele acompanhar/dar suporte. Nunca expõe senha_hash
    // nem dados de outro provedor.
    async ListarMeusClientes(req: AuthRequest, res: Response) {
        const codigoProvedor = Number.parseInt(req.usuario?.codigoProvedor as string);
        if (!codigoProvedor)
            return res.status(400).json({ message: "Sessão sem provedor associado." });

        const contas = await this._contaTvService.ListarPorProvedor(codigoProvedor);
        return res.json({
            data: contas.map((c) => ({
                id: c.id,
                nome: c.nome,
                email: c.email,
                iptvUsuario: c.iptv_usuario,
                iptvSenha: c.iptv_senha,
                iptvVencimento: c.iptv_vencimento,
                statusPagamento: c.status_pagamento,
                criadoEm: c.criado_em,
            })),
        });
    }
}
