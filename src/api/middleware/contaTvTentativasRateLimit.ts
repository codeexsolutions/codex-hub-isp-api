import rateLimit from "express-rate-limit";

// Barra quem fica testando senha (ou email) em sequência: só as tentativas
// erradas contam, então quem acerta nunca é bloqueado. Um limite pra cada rota.
const limitarErros = () => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: { statusCode: 429, message: "Muitas tentativas. Espere alguns minutos e tente de novo." },
});

export const contaTvLoginRateLimit = limitarErros();
export const contaTvTentativasCadastroRateLimit = limitarErros();
