export type linkTesteIptvModel = {
    id: number;
    rotulo: string;
    url: string;
    padrao: boolean;
    codigo_parceiro: string | null;
    valor_mensal: number | null;
    status: "ativo" | "inativo";
    criado_em: string;
}
