import { inject, injectable } from "tsyringe";
import bcrypt from "bcrypt";
import IContaTvServices, { CadastroContaTvResultado } from "../interfaces/IContaTvServices";
import IContaTvRepository, { DadosIptvTeste, ResumoClientesPorProvedor } from "../../core/interfaces/IContaTvRepository";
import ILinkTesteIptvRepository from "../../core/interfaces/ILinkTesteIptvRepository";
import DeylerTrialService from "../../infrastructure/apis/DeylerTrialService";
import MercadoPagoService from "../../infrastructure/apis/MercadoPagoService";
import XtreamStatusService from "../../infrastructure/apis/XtreamStatusService";
import { contaTvModel } from "../../core/models/contaTvModel";
import JwtService from "./JwtServices";
import IProvedorServices from "../interfaces/IProvedorServices";

const SALT_ROUNDS = 10;

function ehDataFutura(data: Date): boolean {
    const hoje = new Date();
    const hojeSemHora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
    const dataSemHora = new Date(data.getFullYear(), data.getMonth(), data.getDate()).getTime();
    return dataSemHora > hojeSemHora;
}

@injectable()
export default class ContaTvServices implements IContaTvServices {

    private readonly _contaTvRepository: IContaTvRepository;
    private readonly _linkTesteIptvRepository: ILinkTesteIptvRepository;
    private readonly _deylerTrialService: DeylerTrialService;
    private readonly _mercadoPagoService: MercadoPagoService;
    private readonly _xtreamStatusService: XtreamStatusService;
    private readonly _provedorServices: IProvedorServices;
    private readonly _jwtService: JwtService;

    constructor(
        @inject("IContaTvRepository") contaTvRepository: IContaTvRepository,
        @inject("ILinkTesteIptvRepository") linkTesteIptvRepository: ILinkTesteIptvRepository,
        @inject(DeylerTrialService) deylerTrialService: DeylerTrialService,
        @inject(MercadoPagoService) mercadoPagoService: MercadoPagoService,
        @inject(XtreamStatusService) xtreamStatusService: XtreamStatusService,
        @inject("IProvedorServices") provedorServices: IProvedorServices,
    ) {
        this._contaTvRepository = contaTvRepository;
        this._linkTesteIptvRepository = linkTesteIptvRepository;
        this._deylerTrialService = deylerTrialService;
        this._mercadoPagoService = mercadoPagoService;
        this._xtreamStatusService = xtreamStatusService;
        this._provedorServices = provedorServices;
        this._jwtService = new JwtService();
    }

    private gerarToken(conta: contaTvModel): string {
        const codigoProvedor = conta.codigo_provedor_fk != null ? conta.codigo_provedor_fk.toString() : "";
        return this._jwtService.GerarToken({ id: conta.id.toString(), codigoProvedor, contaTvId: conta.id.toString(), role: "conta-tv" }, "90d");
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

    // Código de parceiro é opcional: se vier, precisa existir e estar ativo
    // (o cliente cria conta já usando o link de teste daquele parceiro — ex.:
    // P2 Player — em vez do padrão/Deyler). Sem código, cai no padrão, que
    // também é um parceiro (Deyler), só que implícito. Em ambos os casos a
    // conta sai marcada com o código de quem gerou o teste, pra cobrança por
    // volume.
    private async resolverLinkTeste(codigoParceiro?: string | null) {
        const codigoNormalizado = codigoParceiro?.trim().toUpperCase() || null;

        const linkTeste = codigoNormalizado
            ? await this._linkTesteIptvRepository.ObterPorCodigoParceiro(codigoNormalizado)
            : await this._linkTesteIptvRepository.ObterPadrao();

        if (codigoNormalizado && !linkTeste)
            throw new Error("Código de parceiro inválido.");
        if (!linkTeste)
            throw new Error("Nenhum link de teste IPTV configurado no painel ainda.");

        return linkTeste;
    }

    async Cadastrar(nome: string, email: string, senha: string, codigoProvedor?: string | null, codigoParceiro?: string | null): Promise<CadastroContaTvResultado> {
        if (typeof nome !== "string" || typeof email !== "string" || typeof senha !== "string" || !nome.trim() || !email.trim() || senha.length < 6)
            throw new Error("Informe nome, email e uma senha com pelo menos 6 caracteres.");

        const emailNormalizado = email.trim().toLowerCase();
        const existente = await this._contaTvRepository.ObterPorEmail(emailNormalizado);
        if (existente)
            throw new Error("Já existe uma conta com esse email.");

        const codigoProvedorValidado = await this.validarCodigoProvedor(codigoProvedor);
        const linkTeste = await this.resolverLinkTeste(codigoParceiro);

        const iptv = await this._deylerTrialService.GerarTeste(linkTeste.url);
        const senhaHash = await bcrypt.hash(senha, SALT_ROUNDS);

        const conta = await this._contaTvRepository.Criar(nome.trim(), emailNormalizado, senhaHash, iptv, codigoProvedorValidado, linkTeste.codigo_parceiro);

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
        statusPagamento?: string, linkPagamento?: string, codigoParceiro?: string | null,
    ): Promise<CadastroContaTvResultado> {
        if (!nome?.trim() || !email?.trim())
            throw new Error("Informe nome e email.");

        const emailNormalizado = email.trim().toLowerCase();
        const existente = await this._contaTvRepository.ObterPorEmail(emailNormalizado);
        if (existente)
            throw new Error("Já existe uma conta com esse email.");

        const codigoProvedorValidado = await this.validarCodigoProvedor(codigoProvedor);

        let iptv: DadosIptvTeste;
        let codigoParceiroAplicado: string | null = null;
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
            const linkTeste = await this.resolverLinkTeste(codigoParceiro);
            iptv = await this._deylerTrialService.GerarTeste(linkTeste.url);
            codigoParceiroAplicado = linkTeste.codigo_parceiro;
        }

        const senhaHash = await bcrypt.hash(senha, SALT_ROUNDS);
        let conta = await this._contaTvRepository.Criar(nome.trim(), emailNormalizado, senhaHash, iptv, codigoProvedorValidado, codigoParceiroAplicado);

        if (statusPagamento && statusPagamento !== "pendente") {
            if (!["pago", "expirado"].includes(statusPagamento))
                throw new Error("Status inválido.");
            conta = await this._contaTvRepository.DefinirStatusPagamento(conta.id, statusPagamento);
        }

        return { token: this.gerarToken(conta), conta };
    }

    async Login(email: string, senha: string): Promise<CadastroContaTvResultado> {
        const invalido = new Error("Email ou senha inválido.");
        if (typeof email !== "string" || typeof senha !== "string" || !email.trim() || !senha)
            throw invalido;

        const porEmail = await this._contaTvRepository.ObterPorEmail(email.trim().toLowerCase());
        if (porEmail && await bcrypt.compare(senha, porEmail.senha_hash ?? ""))
            return { token: this.gerarToken(porEmail), conta: porEmail };

        // Também aceita o usuário e a senha da lista IPTV. Se duas contas usam
        // a mesma lista não dá pra saber de quem é: só pelo email.
        const daLista = (await this._contaTvRepository.ListarPorIptvUsuario(email.trim()))
            .filter((c) => c.iptv_senha && c.iptv_senha === senha.trim());
        if (daLista.length > 1)
            throw new Error("Esse usuário está em mais de uma conta. Entre com o email.");
        if (!daLista.length)
            throw invalido;

        return { token: this.gerarToken(daLista[0]), conta: daLista[0] };
    }

    // Devolve um token novo: quem usa o app não precisa entrar de novo.
    async ObterMinhaConta(contaId: number): Promise<CadastroContaTvResultado> {
        const conta = await this._contaTvRepository.ObterPorId(contaId);
        if (!conta)
            throw new Error("Conta não encontrada.");
        return { token: this.gerarToken(conta), conta };
    }

    async Listar(): Promise<contaTvModel[]> {
        return await this._contaTvRepository.Listar();
    }

    async DefinirStatusPagamento(id: number, status: string): Promise<contaTvModel> {
        if (!["pendente", "pago", "expirado"].includes(status))
            throw new Error("Status inválido.");
        return await this._contaTvRepository.DefinirStatusPagamento(id, status);
    }

    // Chamado só pelo webhook do Mercado Pago quando um pagamento é
    // aprovado: marca como pago e estende o vencimento pelos dias do plano
    // comprado (metadata.dias da preferência — ver MercadoPagoService).
    async ConfirmarPagamento(id: number, dias: number): Promise<contaTvModel> {
        await this._contaTvRepository.DefinirStatusPagamento(id, "pago");
        if (dias > 0)
            return await this._contaTvRepository.EstenderVencimento(id, dias);
        return await this._contaTvRepository.ObterPorId(id) as contaTvModel;
    }

    // O vencimento salvo no nosso backend só muda quando alguém atualiza
    // manualmente (admin ou cadastro) — não reflete renovações que o
    // cliente fez de verdade na Deyler. A fonte real é o próprio servidor
    // Xtream: consultamos o login (player_api.php) de cada conta e, se o
    // exp_date de lá for mais novo que o nosso, foi porque o cliente pagou
    // e a lista foi renovada — atualizamos sozinhos (ver setInterval em server.ts).
    //
    // Dois passos: 1) corrige o status de TODAS as contas comparando o
    // vencimento já salvo com hoje — é só leitura local, não precisa chamar
    // o Xtream, então roda sempre, mesmo pra quem vence só daqui a meses
    // (sem isso, uma conta com vencimento distante nunca teria o status
    // recalculado, porque nunca entraria no filtro de "perto de vencer").
    // 2) só pras contas perto de vencer (ou já vencidas/sem vencimento
    // salvo, caso do teste de 3h) consulta o Xtream de verdade, pra pegar
    // renovações que a Deyler fez sem avisar — inclusive as que já estão
    // marcadas "expirado" aqui, porque o admin pode ter renovado a lista
    // na mão depois disso (mesmo login, exp_date novo na revenda) e isso
    // só aparece consultando de novo, nunca ficando preso no status salvo.
    // Se o login não existir mais na revenda (teste apagado) ou o próprio
    // servidor disser que a lista está banida/desativada, marca expirado
    // de novo — ninguém renovou de verdade.
    async SincronizarVencimentosComLista(): Promise<void> {
        const UM_DIA_MS = 24 * 60 * 60 * 1000;
        const agora = Date.now();

        const contas = await this._contaTvRepository.Listar();

        for (const conta of contas) {
            if (!conta.iptv_vencimento || conta.status_pagamento === "expirado")
                continue;
            const statusCorreto = ehDataFutura(new Date(conta.iptv_vencimento)) ? "pago" : "pendente";
            if (conta.status_pagamento !== statusCorreto) {
                try {
                    await this._contaTvRepository.DefinirStatusPagamento(conta.id, statusCorreto);
                } catch (erro) {
                    console.error(`Falha ao corrigir status da conta ${conta.id}:`, erro);
                }
            }
        }

        const candidatas = contas.filter((c) => {
            if (!c.iptv_usuario?.trim() || !c.iptv_senha?.trim() || !c.iptv_dns?.trim())
                return false;
            if (!c.iptv_vencimento)
                return true;
            return new Date(c.iptv_vencimento).getTime() - agora <= UM_DIA_MS;
        });

        for (const conta of candidatas) {
            try {
                const resultado = await this._xtreamStatusService.ConsultarStatus(conta.iptv_dns!, conta.iptv_usuario!, conta.iptv_senha!);
                if (resultado === null)
                    continue;

                // Servidor respondeu e recusou o login — usuário/senha não
                // existem mais na revenda (ex: teste expirado foi apagado lá).
                // Não dá pra saber o vencimento real, então só marca expirado.
                if (resultado === "invalido") {
                    await this._contaTvRepository.DefinirStatusPagamento(conta.id, "expirado");
                    continue;
                }

                const { vencimento: vencimentoReal, status: statusXtream } = resultado;

                // Quem manda é a data que vem da lista — se não tiver vencimento
                // salvo, ou se o que está salvo for diferente do real (incluindo
                // pra trás, caso alguém tenha digitado errado na mão), substitui
                // pelo valor do Xtream.
                const vencimentoAtual = conta.iptv_vencimento ? new Date(conta.iptv_vencimento).getTime() : null;
                if (vencimentoAtual === null || vencimentoReal.getTime() !== vencimentoAtual)
                    await this._contaTvRepository.AtualizarVencimento(conta.id, vencimentoReal);

                // Status é a data (sem hora) combinada com o status cru do Xtream:
                // vencimento depois de hoje = pago, hoje ou antes = pendente — mas
                // se o próprio servidor disser que a lista está banida/desativada/
                // expirada, a conta está morta de verdade (ninguém renovou) e vai
                // direto pra expirado, mesmo com data futura (ex: cliente banido
                // antes de vencer continua "Banned" lá).
                const statusBloqueadoNoServidor = ["expired", "banned", "disabled"].includes(statusXtream.toLowerCase());
                const statusCorreto = statusBloqueadoNoServidor
                    ? "expirado"
                    : ehDataFutura(vencimentoReal) ? "pago" : "pendente";
                if (conta.status_pagamento !== statusCorreto)
                    await this._contaTvRepository.DefinirStatusPagamento(conta.id, statusCorreto);
            } catch (erro) {
                console.error(`Falha ao sincronizar vencimento da conta ${conta.id}:`, erro);
            }
        }
    }

    async DefinirIptv(id: number, usuario: string, senha: string, dns: string, vencimento: string | null, linkPagamento?: string | null): Promise<contaTvModel> {
        if (!usuario?.trim() || !senha?.trim() || !dns?.trim())
            throw new Error("Informe usuário, senha e DNS.");
        return await this._contaTvRepository.DefinirIptv(
            id, usuario.trim(), senha.trim(), dns.trim(), vencimento ? new Date(vencimento) : null, linkPagamento?.trim() || null,
        );
    }

    // Pro admin mandar um novo link de renovação pra um cliente já
    // existente (ex: o link anterior expirou, ou é hora de cobrar de novo).
    // plano: "30" (R$25/30 dias) ou "90" (R$75/90 dias) — ver PLANOS_RENOVACAO.
    async GerarCobranca(id: number, plano: string): Promise<contaTvModel> {
        const conta = await this._contaTvRepository.ObterPorId(id);
        if (!conta)
            throw new Error("Conta não encontrada.");

        const cobranca = await this._mercadoPagoService.CriarCobranca(conta.id.toString(), plano);
        return await this._contaTvRepository.AtualizarLinkPagamento(conta.id, cobranca.linkPagamento);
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
