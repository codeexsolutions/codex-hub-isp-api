import { linkTesteIptvModel } from "../models/linkTesteIptvModel";

export default interface ILinkTesteIptvRepository {
    Listar(): Promise<linkTesteIptvModel[]>;
    ObterPadrao(): Promise<linkTesteIptvModel | null>;
    ObterPorCodigoParceiro(codigo: string): Promise<linkTesteIptvModel | null>;
    Criar(rotulo: string, url: string): Promise<linkTesteIptvModel>;
    DefinirPadrao(id: number): Promise<linkTesteIptvModel>;
    DefinirParceiro(id: number, valorMensal: number | null): Promise<linkTesteIptvModel>;
    RemoverParceiro(id: number): Promise<linkTesteIptvModel>;
    DefinirStatusParceiro(id: number, status: string): Promise<linkTesteIptvModel>;
}
