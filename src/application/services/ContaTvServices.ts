import { inject, injectable } from "tsyringe";
import bcrypt from "bcrypt";
import IContaTvServices, { CadastroContaTvResultado } from "../interfaces/IContaTvServices";
import IContaTvRepository, { DadosIptvTeste, ResumoClientesPorProvedor } from "../../core/interfaces/IContaTvRepository";
import ILinkTesteIptvRepository from "../../core/interfaces/ILinkTesteIptvRepository";
import DeylerTrialService from "../../infrastructure/apis/DeylerTrialService";
import { contaTvModel } from "../../core/models/contaTvModel";
import JwtService from "./JwtServices";
import IProvedorServices from "../interfaces/IProvedorServices";

const SALT_ROUNDS = 10;

@injectable()
export default class ContaTvServices implements IContaTvServices {

    private readonly _contaTvRepository: IContaTvRepository;
    private readonly _linkTesteIptvRepository: ILinkTesteIptvRepository;
    private readonly _deylerTrialService: DeylerTrialService;
    private readonly _provedorServices: IProvedorServices;
    private readonly _jwtService: JwtService;

    constructor(
        @inject("IContaTvRepository") contaTvRepository: IContaTvRepository,
        @inject("ILinkTesteIptvRepository") linkTesteIptvRepository: ILinkTesteIptvRepository,
        @inject(DeylerTrialService) deylerTrialService: DeylerTrialService,
        @inject("IProvedorServices") provedorServices: IProvedorServices,
    ) {
        this._contaTvRepository = contaTvRepository;
        this._linkTesteIptvRepository = linkTesteIptvRepository;
        this._deylerTrialService = deylerTrialService;
        this._provedorServices = provedorServices;
        this._jwtService = new JwtService();
    }

    private gerarToken(conta: contaTvModel): string {
        const codigoProvedor = conta.codigo_provedor_fk != null ? conta.codigo_provedor_fk.toString() : "";
        return this._jwtService.GerarToken({ id: conta.id.toString(), codigoProvedor, contaTvId: conta.id.toString(), role: "conta-tv" });
    }

    // Código de provedor é opcional: se vier, precisa existir (o cliente
    // vira "de provedor" — herda o branding dele e entra na conta, pra ser
    // usado depois na cobrança por volume de clientes gerados).
    private async validarCodigoProvedor(codigoProvedor?: string | null): Promise<number | null> {
        if (!codigoProvedor?.trim())
            return null;

        try {
            await this._provedorServices.ObterProvedor(codigoProvedor.trim());
        } catch {
            throw new Error("Código de provedor inválido.");
        }

        return Number.parseInt(codigoProvedor.trim());
    }

    async Cadastrar(nome: string, email: string, senha: string, codigoProvedor?: string | null): Promise<CadastroContaTvResultado> {
        if (!nome?.trim() || !email?.trim() || !senha || senha.length < 6)
            throw new Error("Informe nome, email e uma senha com pelo menos 6 caracteres.");

        const emailNormalizado = email.trim().toLowerCase();
        const existente = await this._contaTvRepository.ObterPorEmail(emailNormalizado);
        if (existente)
            throw new Error("Já existe uma conta com esse email.");

        const codigoProvedorValidado = await this.validarCodigoProvedor(codigoProvedor);

        const linkTeste = await this._linkTesteIptvRepository.ObterPadrao();
        if (!linkTeste)
            throw new Error("Nenhum link de teste IPTV configurado no painel ainda.");

        const iptv = await this._deylerTrialService.GerarTeste(linkTeste.url);
        const senhaHash = await bcrypt.hash(senha, SALT_ROUNDS);

        const conta = await this._contaTvRepository.Criar(nome.trim(), emailNormalizado, senhaHash, iptv, codigoProvedorValidado);

        return { token: this.gerarToken(conta), conta };
    }

    // Cadastro pelo próprio admin — tudo opcional além de nome/email (o app
    // ainda não está nas lojas, então o admin pode já saber a credencial
    // IPTV de verdade do cliente, por exemplo migrando de outro sistema, em
    // vez de gerar um teste novo). Só chama o gerador de teste (Deyler) se o
    // admin não informou usuário/senha/dns IPTV manualmente.
    async CadastrarManual(
        nome: string, email: string, senha: string, codigoProvedor?: string | null,
        iptvManual?: { usuario?: string; senha?: string; dns?: string; vencimento?: string | null },
        statusPagamento?: string, linkPagamento?: string,
    ): Promise<CadastroContaTvResultado> {
        if (!nome?.trim() || !email?.trim())
            throw new Error("Informe nome e email.");

        const emailNormalizado = email.trim().toLowerCase();
        const existente = await this._contaTvRepository.ObterPorEmail(emailNormalizado);
        if (existente)
            throw new Error("Já existe uma conta com esse email.");

        const codigoProvedorValidado = await this.validarCodigoProvedor(codigoProvedor);

        let iptv: DadosIptvTeste;
        if (iptvManual?.usuario?.trim() && iptvManual?.senha?.trim() && iptvManual?.dns?.trim()) {
            iptv = {
                usuario: iptvManual.usuario.trim(),
                senha: iptvManual.senha.trim(),
                dns: iptvManual.dns.trim(),
                pacote: "",
                vencimento: iptvManual.vencimento ? new Date(iptvManual.vencimento) : new Date(Date.now() + 3 * 60 * 60 * 1000),
                linkPagamento: linkPagamento?.trim() || "",
            };
        } else {
            const linkTeste = await this._linkTesteIptvRepository.ObterPadrao();
            if (!linkTeste)
                throw new Error("Nenhum link de teste IPTV configurado no painel ainda.");
            iptv = await this._deylerTrialService.GerarTeste(linkTeste.url);
        }

        const senhaHash = await bcrypt.hash(senha, SALT_ROUNDS);
        let conta = await this._contaTvRepository.Criar(nome.trim(), emailNormalizado, senhaHash, iptv, codigoProvedorValidado);

        if (statusPagamento && statusPagamento !== "pendente") {
            if (!["pago", "expirado"].includes(statusPagamento))
                throw new Error("Status inválido.");
            conta = await this._contaTvRepository.DefinirStatusPagamento(conta.id, statusPagamento);
        }

        return { token: this.gerarToken(conta), conta };
    }

    async Login(email: string, senha: string): Promise<CadastroContaTvResultado> {
        const conta = await this._contaTvRepository.ObterPorEmail(email?.trim().toLowerCase());
        if (!conta || !(await bcrypt.compare(senha ?? "", conta.senha_hash ?? "")))
            throw new Error("Email ou senha inválido.");

        return { token: this.gerarToken(conta), conta };
    }

    async ObterMinhaConta(contaId: number): Promise<contaTvModel> {
        const conta = await this._contaTvRepository.ObterPorId(contaId);
        if (!conta)
            throw new Error("Conta não encontrada.");
        return conta;
    }

    async Listar(): Promise<contaTvModel[]> {
        return await this._contaTvRepository.Listar();
    }

    async DefinirStatusPagamento(id: number, status: string): Promise<contaTvModel> {
        if (!["pendente", "pago", "expirado"].includes(status))
            throw new Error("Status inválido.");
        return await this._contaTvRepository.DefinirStatusPagamento(id, status);
    }

    async DefinirIptv(id: number, usuario: string, senha: string, dns: string, vencimento: string | null, linkPagamento?: string | null): Promise<contaTvModel> {
        if (!usuario?.trim() || !senha?.trim() || !dns?.trim())
            throw new Error("Informe usuário, senha e DNS.");
        return await this._contaTvRepository.DefinirIptv(
            id, usuario.trim(), senha.trim(), dns.trim(), vencimento ? new Date(vencimento) : null, linkPagamento?.trim() || null,
        );
    }

    async DefinirCodigoProvedor(id: number, codigoProvedor?: string | null): Promise<contaTvModel> {
        const codigoProvedorValidado = await this.validarCodigoProvedor(codigoProvedor);
        return await this._contaTvRepository.DefinirCodigoProvedor(id, codigoProvedorValidado);
    }

    async ContarNaoNotificadas(): Promise<number> {
        return await this._contaTvRepository.ContarNaoNotificadas();
    }

    async MarcarNotificada(id: number): Promise<void> {
        await this._contaTvRepository.MarcarNotificada(id);
    }

    async Excluir(id: number): Promise<void> {
        await this._contaTvRepository.Excluir(id);
    }

    async ResumoPorProvedor(): Promise<ResumoClientesPorProvedor[]> {
        return await this._contaTvRepository.ResumoPorProvedor();
    }

    async ListarPorProvedor(codigoProvedor: number): Promise<contaTvModel[]> {
        return await this._contaTvRepository.ListarPorProvedor(codigoProvedor);
    }
}
