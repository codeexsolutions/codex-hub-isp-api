import { contaTvModel } from "../models/contaTvModel";

export type DadosIptvTeste = {
    usuario: string;
    senha: string;
    dns: string;
    pacote: string;
    vencimento: Date;
    linkPagamento: string;
};

export type ResumoClientesPorProvedor = {
    codigo_provedor_fk: number;
    total: number;
};

export default interface IContaTvRepository {
    ObterPorEmail(email: string): Promise<contaTvModel | null>;
    ListarPorIptvUsuario(usuario: string): Promise<contaTvModel[]>;
    ObterPorId(id: number): Promise<contaTvModel | null>;
    Criar(nome: string, email: string, senhaHash: string, iptv: DadosIptvTeste, codigoProvedor: number | null, codigoParceiro: string | null): Promise<contaTvModel>;
    Listar(): Promise<contaTvModel[]>;
    DefinirStatusPagamento(id: number, status: string): Promise<contaTvModel>;
    DefinirIptv(id: number, usuario: string, senha: string, dns: string, vencimento: Date | null, linkPagamento: string | null): Promise<contaTvModel>;
    AtualizarLinkPagamento(id: number, linkPagamento: string): Promise<contaTvModel>;
    EstenderVencimento(id: number, dias: number): Promise<contaTvModel>;
    AtualizarVencimento(id: number, vencimento: Date): Promise<contaTvModel>;
    DefinirCodigoProvedor(id: number, codigoProvedor: number | null): Promise<contaTvModel>;
    ContarNaoNotificadas(): Promise<number>;
    MarcarNotificada(id: number): Promise<void>;
    Excluir(id: number): Promise<void>;
    ResumoPorProvedor(): Promise<ResumoClientesPorProvedor[]>;
    ListarPorProvedor(codigoProvedor: number): Promise<contaTvModel[]>;
}
