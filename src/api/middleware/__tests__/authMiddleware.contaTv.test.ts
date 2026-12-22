import { describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";

process.env.ACCESS_SECRET = "teste-acesso";
import { authMiddleware } from "../authMiddleware";

function chamar(payload: object, baseUrl: string) {
    const next = vi.fn();
    const res: any = { status: vi.fn(() => res), json: vi.fn(() => res) };
    authMiddleware({ headers: { authorization: `Bearer ${jwt.sign(payload, "teste-acesso")}` }, baseUrl } as any, res, next);
    return { passou: next.mock.calls.length === 1, status: res.status.mock.calls[0]?.[0] };
}

describe("token do cliente do app de TV", () => {
    const cliente = { id: "7", codigoProvedor: "5", contaTvId: "7", role: "conta-tv" };
    it("passa só nas rotas dele", () => {
        expect(chamar(cliente, "/v1/synk-tv").passou).toBe(true);
        for (const r of ["/v1/painel/provedor/synk-tv-clientes", "/v1/painel/admin/synk-tv-clientes", "/v1/painel", "/v1/notifications", ""])
            expect(chamar(cliente, r)).toEqual({ passou: false, status: 403 });
    });
    it("provedor, admin e parceiro seguem iguais", () => {
        for (const role of [undefined, "admin", "parceiro", "revendedor"])
            expect(chamar({ id: "1", codigoProvedor: "5", role }, "/v1/painel/provedor/synk-tv-clientes").passou).toBe(true);
    });
});
