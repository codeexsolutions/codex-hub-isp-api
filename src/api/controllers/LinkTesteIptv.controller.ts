import { inject, injectable } from "tsyringe";
import { Request, Response } from "express";
import ILinkTesteIptvServices from "../../application/interfaces/ILinkTesteIptvServices";

@injectable()
export default class LinkTesteIptvController {

    private readonly _linkTesteIptvService: ILinkTesteIptvServices;

    constructor(@inject("ILinkTesteIptvServices") linkTesteIptvService: ILinkTesteIptvServices) {
        this._linkTesteIptvService = linkTesteIptvService;
    }

    async Listar(req: Request, res: Response) {
        const links = await this._linkTesteIptvService.Listar();
        return res.json({ data: links });
    }

    async Criar(req: Request, res: Response) {
        const { rotulo, url } = req.body || {};

        try {
            const link = await this._linkTesteIptvService.Criar(rotulo, url);
            return res.status(201).json({ data: link });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async DefinirPadrao(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);

        try {
            const link = await this._linkTesteIptvService.DefinirPadrao(id);
            return res.json({ data: link });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async DefinirParceiro(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { valorMensal } = req.body || {};

        try {
            const link = await this._linkTesteIptvService.DefinirParceiro(id, valorMensal != null ? Number(valorMensal) : null);
            return res.json({ data: link });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async RemoverParceiro(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);

        try {
            const link = await this._linkTesteIptvService.RemoverParceiro(id);
            return res.json({ data: link });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }

    async DefinirStatusParceiro(req: Request, res: Response) {
        const id = Number.parseInt(req.params.id as string);
        const { status } = req.body || {};

        try {
            const link = await this._linkTesteIptvService.DefinirStatusParceiro(id, status);
            return res.json({ data: link });
        } catch (error: any) {
            return res.status(400).json({ message: error.message });
        }
    }
}
