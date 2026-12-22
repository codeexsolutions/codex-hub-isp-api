import { inject, injectable } from "tsyringe";
import { randomBytes } from "crypto";
import { Request, Response } from "express";
import { AuthRequest } from "../middleware/IAuthRequest";
import IContaTvServices from "../../application/interfaces/IContaTvServices";

// Cliente cadastrado manualmente pelo admin (ver CadastrarManual) ainda não
// usa o app — login/senha de conta synk-tv não importa pra ele por enquanto,
// então uma senha aleatória satisfaz a regra de "pelo menos 6 caracteres"
// sem o admin ter que inventar uma.
function senhaAleatoria(): string {
    return randomBytes(9).toString("base64url");
}

// Monta o objeto de credenciais IPTV que o app salva de forma transparente
// (nunca expõe senha_hash nem id interno de pagamento sensível).
function paraResposta(resultado: { token: string; conta: any }) {
    const { token, conta } = resultado;
    return {
        token,
        nome: conta.nome,
        email: conta.email,
        iptv: { usuario: conta.iptv_usuario, senha: conta.iptv_senha, dns: conta.iptv_dns },
        vencimento: conta.iptv_vencimento,
        statusPagamento: conta.status_pagamento,
        linkPagamento: conta.link_pagamento,
        codigoProvedor: conta.codigo_provedor_fk ? String(conta.codigo_provedor_fk) : null,
        codigoParceiro: conta.codigo_parceiro_fk ?? null,
    };
}

@injectable()
export default class ContaTvController {

    private readonly _contaTvService: IContaTvServices;

    constructor(@inject("IContaTvServices") contaTvService: IContaTvServices) {
        this._contaTvService = contaTvService;
    }

    async Cadastrar(req: Request, res: Response) {
        const { nome, email, senha, codigoProvedor, codigoParceiro } = req.body || {};

        try {
            const resultado = await this._contaTvService.Cadastrar(nome, email, senha, codigoProvedor, codigoParceiro);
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
            const resultado = await this._contaTvService.ObterMinhaConta(contaId);
            return res.json({ data: paraResposta(resultado) });
        } catch (error: any) {
            return res.status(404).json({ message: error.message });
        }
    }

    // O próprio cliente apaga a conta pelo app (exigência da App Store e da
    // Play Store). O id vem do token, nunca do pedido.
    async ExcluirMinha(req: AuthRequest, res: Response) {
        const contaId = Number.parseInt(req.usuario?.contaTvId as string);

        try {
            await this._contaTvService.Excluir(contaId);
            return res.json({ data: { ok: true } });
        } catch {
            return res.status(500).json({ message: "Não deu pra excluir agora. Tente de novo." });
        }
    }

    // --- Admin (painel) ---

    async Listar(req: Request, res: Response) {
        const contas = await this._contaTvService.Listar();
        return res.json({ data: contas.map(({ senha_hash, ...resto }) => resto) });
    }

    // Cadastro feito pelo próprio admin — enquanto o app não está nas lojas,
    // o cliente não consegue se cadastrar sozinho. Só nome/email são
    // obrigatórios; se usuário/senha/dns IPTV não vierem, gera um teste
    // automático (mesmo fluxo do cadastro público) — senão usa a credencial
    // informada direto (ex.: migrando um cliente de outro sistema).
    async CadastrarManual(req: Request, res: Response) {
        const { nome, email, senha, codigoProvedor, iptvUsuario, iptvSenha, iptvDns, vencimento, statusPagamento, linkPagamento, codigoParceiro } = req.body || {};

        try {
            const resultado = await this._contaTvService.CadastrarManual(
                nome, email, senha || senhaAleatoria(), codigoProvedor,
                { usuario: iptvUsuario, senha: iptvSenha, dns: iptvDns, vencimento },
                statusPagamento, linkPagamento, codigoParceiro,
            );
            const { senha_hash, ...conta } = resultado.conta as any;
            return res.status(201).json({ data: conta });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    // Vincula (ou desvincula, mandando codigoProvedor vazio) um cliente já
    // existente a um provedor — pra quem foi cadastrado antes desse campo
    // existir, ou cadastrado sem código por engano, aparecer no painel certo.
    async DefinirProvedor(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { codigoProvedor } = req.body || {};

        try {
            const conta = await this._contaTvService.DefinirCodigoProvedor(id, codigoProvedor);
            const { senha_hash, ...resto } = conta as any;
            return res.json({ data: resto });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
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

    async GerarCobranca(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { plano } = req.body || {};

        try {
            const conta = await this._contaTvService.GerarCobranca(id, plano);
            const { senha_hash, ...resto } = conta as any;
            return res.json({ data: resto });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async DefinirIptv(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { usuario, senha, dns, vencimento, linkPagamento } = req.body || {};

        try {
            const conta = await this._contaTvService.DefinirIptv(id, usuario, senha, dns, vencimento ?? null, linkPagamento ?? null);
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

    // Dispara na hora a mesma varredura que roda sozinha de 1 em 1 hora
    // (ver setInterval em server.ts) — útil pra forçar a atualização sem
    // esperar o próximo ciclo.
    async SincronizarVencimentos(req: Request, res: Response) {
        try {
            await this._contaTvService.SincronizarVencimentosComLista();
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
