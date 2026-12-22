import { inject, injectable } from "tsyringe";
import IContaTvRepository, { DadosIptvTeste, ResumoClientesPorProvedor } from "../../core/interfaces/IContaTvRepository";
import IDBContext from "../interfaces/IDbContext";
import { contaTvModel } from "../../core/models/contaTvModel";

@injectable()
export default class ContaTvRepository implements IContaTvRepository {

    private readonly _db: IDBContext;

    constructor(@inject("IDBContext") db: IDBContext) {
        this._db = db;
    }

    async ObterPorEmail(email: string): Promise<contaTvModel | null> {
        const select = `SELECT * FROM contas_tv WHERE email = $1;`;
        const result = await this._db.Execulte<contaTvModel>(select, [email]);
        return result[0] ?? null;
    }

    async ListarPorIptvUsuario(usuario: string): Promise<contaTvModel[]> {
        const select = `SELECT * FROM contas_tv WHERE iptv_usuario = $1;`;
        return await this._db.Execulte<contaTvModel>(select, [usuario]);
    }

    async ObterPorId(id: number): Promise<contaTvModel | null> {
        const select = `SELECT * FROM contas_tv WHERE id = $1;`;
        const result = await this._db.Execulte<contaTvModel>(select, [id]);
        return result[0] ?? null;
    }

    async Criar(nome: string, email: string, senhaHash: string, iptv: DadosIptvTeste, codigoProvedor: number | null, codigoParceiro: string | null): Promise<contaTvModel> {
        const insert = `INSERT INTO contas_tv
            (nome, email, senha_hash, iptv_usuario, iptv_senha, iptv_dns, iptv_pacote, iptv_vencimento, link_pagamento, codigo_provedor_fk, codigo_parceiro_fk)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(insert, [
            nome, email, senhaHash,
            iptv.usuario, iptv.senha, iptv.dns, iptv.pacote, iptv.vencimento, iptv.linkPagamento, codigoProvedor, codigoParceiro,
        ]);
        return result[0];
    }

    async Listar(): Promise<contaTvModel[]> {
        const select = `SELECT * FROM contas_tv ORDER BY criado_em DESC;`;
        return await this._db.Execulte<contaTvModel>(select, []);
    }

    async DefinirStatusPagamento(id: number, status: string): Promise<contaTvModel> {
        const update = `UPDATE contas_tv SET status_pagamento = $1 WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [status, id]);
        return result[0];
    }

    async DefinirIptv(id: number, usuario: string, senha: string, dns: string, vencimento: Date | null, linkPagamento: string | null): Promise<contaTvModel> {
        const update = `UPDATE contas_tv SET iptv_usuario = $1, iptv_senha = $2, iptv_dns = $3, iptv_vencimento = $4, link_pagamento = $5 WHERE id = $6 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [usuario, senha, dns, vencimento, linkPagamento, id]);
        return result[0];
    }

    async AtualizarLinkPagamento(id: number, linkPagamento: string): Promise<contaTvModel> {
        const update = `UPDATE contas_tv SET link_pagamento = $1 WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [linkPagamento, id]);
        return result[0];
    }

    // Renova a partir do vencimento atual (se ainda não venceu) ou de agora
    // (se já tiver vencido) — assim um pagamento feito antes do vencimento
    // não "perde" os dias que ainda restavam.
    async EstenderVencimento(id: number, dias: number): Promise<contaTvModel> {
        const update = `UPDATE contas_tv
            SET iptv_vencimento = GREATEST(iptv_vencimento, now()) + ($1 || ' days')::interval
            WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [dias, id]);
        return result[0];
    }

    async AtualizarVencimento(id: number, vencimento: Date): Promise<contaTvModel> {
        const update = `UPDATE contas_tv SET iptv_vencimento = $1 WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [vencimento, id]);
        return result[0];
    }

    async DefinirCodigoProvedor(id: number, codigoProvedor: number | null): Promise<contaTvModel> {
        const update = `UPDATE contas_tv SET codigo_provedor_fk = $1 WHERE id = $2 RETURNING *;`;
        const result = await this._db.Execulte<contaTvModel>(update, [codigoProvedor, id]);
        return result[0];
    }

    async ContarNaoNotificadas(): Promise<number> {
        const select = `SELECT COUNT(*)::int AS total FROM contas_tv WHERE notificado = false;`;
        const result = await this._db.Execulte<{ total: number }>(select, []);
        return result[0]?.total ?? 0;
    }

    async MarcarNotificada(id: number): Promise<void> {
        await this._db.Execulte(`UPDATE contas_tv SET notificado = true WHERE id = $1;`, [id]);
    }

    async Excluir(id: number): Promise<void> {
        await this._db.Execulte(`DELETE FROM contas_tv WHERE id = $1;`, [id]);
    }

    async ResumoPorProvedor(): Promise<ResumoClientesPorProvedor[]> {
        const select = `SELECT codigo_provedor_fk, COUNT(*)::int AS total
            FROM contas_tv WHERE codigo_provedor_fk IS NOT NULL
            GROUP BY codigo_provedor_fk ORDER BY total DESC;`;
        return await this._db.Execulte<ResumoClientesPorProvedor>(select, []);
    }

    async ListarPorProvedor(codigoProvedor: number): Promise<contaTvModel[]> {
        const select = `SELECT * FROM contas_tv WHERE codigo_provedor_fk = $1 ORDER BY criado_em DESC;`;
        return await this._db.Execulte<contaTvModel>(select, [codigoProvedor]);
    }
}
