import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

process.env.ACCESS_SECRET = "teste-acesso";
process.env.REFRESH_SECRET = "teste-refresh";
import ContaTvServices from "../ContaTvServices";

const conta = (extra: object = {}) => ({
    id: 7, nome: "Ana", email: "ana@x.com", senha_hash: bcrypt.hashSync("segredo1", 4),
    iptv_usuario: "111", iptv_senha: "222", codigo_provedor_fk: 5, ...extra,
});
let repo: any;
let servico: ContaTvServices;
beforeEach(() => {
    repo = { ObterPorEmail: vi.fn(async (e: string) => (e === "ana@x.com" ? conta() : null)), ListarPorIptvUsuario: vi.fn(async (u: string) => (u === "111" ? [conta()] : [])), ObterPorId: vi.fn(async () => conta()) };
    servico = new ContaTvServices(repo, {} as any, {} as any, {} as any, {} as any, {} as any);
});

describe("login da conta synk-tv", () => {
    it("entra com email e senha, por 90 dias", async () => {
        const r = await servico.Login(" ANA@x.com ", "segredo1");
        const t = jwt.verify(r.token, "teste-acesso") as any;
        expect(t.role).toBe("conta-tv");
        expect(t.exp - t.iat).toBe(90 * 24 * 60 * 60);
    });
    it("entra com o usuário e a senha da lista", async () => {
        expect((await servico.Login("111", "222")).conta.id).toBe(7);
    });
    it("mesma mensagem pra senha errada, email inexistente e lixo", async () => {
        for (const [e, s] of [["ana@x.com", "errada"], ["ana@x.com", "222"], ["nao@x.com", "segredo1"], ["111", "segredo1"], ["", ""], [{ a: 1 }, ["x"]], [undefined, null]] as any[])
            await expect(servico.Login(e, s)).rejects.toThrow("Email ou senha inválido.");
    });
    it("conta sem senha de lista não abre com senha vazia ou espaço", async () => {
        repo.ListarPorIptvUsuario = vi.fn(async () => [conta({ iptv_senha: "" }), conta({ iptv_senha: null })]);
        await expect(servico.Login("111", " ")).rejects.toThrow("Email ou senha inválido.");
    });
    it("lista usada por duas contas: só pelo email", async () => {
        repo.ListarPorIptvUsuario = vi.fn(async () => [conta(), conta({ id: 8 })]);
        await expect(servico.Login("111", "222")).rejects.toThrow("mais de uma conta");
    });
    it("minha conta devolve token novo", async () => {
        expect((jwt.verify((await servico.ObterMinhaConta(7)).token, "teste-acesso") as any).contaTvId).toBe("7");
    });
});
