import { Response, NextFunction } from "express";
import { AuthRequest } from "./IAuthRequest";
import jwt from 'jsonwebtoken'
import "dotenv/config";

export function authMiddleware(req: AuthRequest, res: Response, next: NextFunction){

      const authHeader = req.headers.authorization;

      if (!authHeader)
        return res.status(401).json({
            message: "Token não informado"
        });

     const [, token] = authHeader.split(" ");

     try {

        const payload = jwt.verify(
            token,
            process.env.ACCESS_SECRET!
        ) as any;

        // O token do cliente do app de TV vale só nas rotas dele. Sem isto ele
        // passava nas rotas de painel que só conferem "tem token válido" e
        // via os clientes (com a senha IPTV) do provedor.
        if (payload.role === "conta-tv" && !/\/synk-tv$/.test(req.baseUrl))
            return res.status(403).json({
                message: "Acesso restrito ao painel."
            });

        req.usuario = payload;

        next();

    } catch {

        return res.status(401).json({
            message: "Token inválido"
        });

    }

}
