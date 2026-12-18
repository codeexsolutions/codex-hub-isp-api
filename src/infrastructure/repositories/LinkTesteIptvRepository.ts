import { inject, injectable } from "tsyringe";
import ILinkTesteIptvRepository from "../../core/interfaces/ILinkTesteIptvRepository";
import IDBContext from "../interfaces/IDbContext";
import { linkTesteIptvModel } from "../../core/models/linkTesteIptvModel";
import { gerarCodigoParceiro } from "../../common/utilities/codigoParceiro";

@injectable()
export default class LinkTesteIptvRepository implements ILinkTesteIptvRepository {

    private readonly _db: IDBContext;

    constructor(@inject("IDBContext") db: IDBContext) {
        this._db = db;
    }

    async Listar(): Promise<linkTesteIptvModel[]> {
        const select = `SELECT * FROM links_teste_iptv ORDER BY padrao DESC, criado_em DESC;`;
        return await this._db.Execulte<linkTesteIptvModel>(select, []);
    }

    async ObterPadrao(): Promise<linkTesteIptvModel | null> {
        const select = `SELECT * FROM links_teste_iptv WHERE padrao = true LIMIT 1;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(select, []);
        return result[0] ?? null;
    }

    async ObterPorCodigoParceiro(codigo: string): Promise<linkTesteIptvModel | null> {
        const select = `SELECT * FROM links_teste_iptv WHERE codigo_parceiro = $1 AND status = 'ativo' LIMIT 1;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(select, [codigo]);
        return result[0] ?? null;
    }

    async Criar(rotulo: string, url: string): Promise<linkTesteIptvModel> {
        const insert = `INSERT INTO links_teste_iptv (rotulo, url) VALUES ($1, $2) RETURNING *;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(insert, [rotulo, url]);
        return result[0];
    }

    // Só um pode ser padrão — desmarca todos antes de marcar o escolhido
    // (o índice único parcial em `padrao` garante isso mesmo se essas duas
    // instruções não rodarem como transação).
    async DefinirPadrao(id: number): Promise<linkTesteIptvModel> {
        await this._db.Execulte(`UPDATE links_teste_iptv SET padrao = false WHERE padrao = true;`, []);
        const update = `UPDATE links_teste_iptv SET padrao = true WHERE id = $1 RETURNING *;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(update, [id]);
        return result[0];
    }

    // Gera um código novo e tenta de novo em caso de colisão rarísima com
    // outro já existente (índice único em codigo_parceiro).
    async DefinirParceiro(id: number, valorMensal: number | null): Promise<linkTesteIptvModel> {
        const MAX_TENTATIVAS = 10;
        for (let tentativa = 0; tentativa < MAX_TENTATIVAS; tentativa++) {
            try {
                const update = `UPDATE links_teste_iptv SET codigo_parceiro = $1, valor_mensal = $2 WHERE id = $3 RETURNING *;`;
                const result = await this._db.Execulte<linkTesteIptvModel>(update, [gerarCodigoParceiro(), valorMensal, id]);
                return result[0];
            } catch (error: any) {
                if (!/duplicate key/i.test(error.message ?? ""))
                    throw error;
            }
        }
        throw new Error("Não foi possível gerar um código de parceiro único. Tente novamente.");
    }

    async RemoverParceiro(id: number): Promise<linkTesteIptvModel> {
        const update = `UPDATE links_teste_iptv SET codigo_parceiro = NULL, valor_mensal = NULL WHERE id = $1 RETURNING *;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(update, [id]);
        return result[0];
    }

    async DefinirStatusParceiro(id: number, status: string): Promise<linkTesteIptvModel> {
        const update = `UPDATE links_teste_iptv SET status = $1 WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<linkTesteIptvModel>(update, [status, id]);
        return result[0];
    }
}
