import { contaTvModel } from "../../core/models/contaTvModel";
import { ResumoClientesPorProvedor } from "../../core/interfaces/IContaTvRepository";

export type CadastroContaTvResultado = {
    token: string;
    conta: contaTvModel;
};

export default interface IContaTvServices {
    Cadastrar(nome: string, email: string, senha: string, codigoProvedor?: string | null, codigoParceiro?: string | null): Promise<CadastroContaTvResultado>;
    CadastrarManual(
        nome: string, email: string, senha: string, codigoProvedor?: string | null,
        iptvManual?: { usuario?: string; senha?: string; dns?: string; vencimento?: string | null },
        statusPagamento?: string, linkPagamento?: string, codigoParceiro?: string | null,
    ): Promise<CadastroContaTvResultado>;
    Login(email: string, senha: string): Promise<CadastroContaTvResultado>;
    ObterMinhaConta(contaId: number): Promise<CadastroContaTvResultado>;

    Listar(): Promise<contaTvModel[]>;
    DefinirStatusPagamento(id: number, status: string): Promise<contaTvModel>;
    ConfirmarPagamento(id: number, dias: number): Promise<contaTvModel>;
    SincronizarVencimentosComLista(): Promise<void>;
    DefinirIptv(id: number, usuario: string, senha: string, dns: string, vencimento: string | null, linkPagamento?: string | null): Promise<contaTvModel>;
    GerarCobranca(id: number, plano: string): Promise<contaTvModel>;
    DefinirCodigoProvedor(id: number, codigoProvedor?: string | null): Promise<contaTvModel>;
    ContarNaoNotificadas(): Promise<number>;
    MarcarNotificada(id: number): Promise<void>;
    Excluir(id: number): Promise<void>;
    ResumoPorProvedor(): Promise<ResumoClientesPorProvedor[]>;
    ListarPorProvedor(codigoProvedor: number): Promise<contaTvModel[]>;
}
