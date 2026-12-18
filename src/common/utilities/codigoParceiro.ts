// 1 letra (sem I/O ambíguos) + 3 números — fácil de digitar no controle da
// TV. Formato fixo de 4 caracteres, diferente do cupom genérico de 8.
const LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITOS = "0123456789";

export function gerarCodigoParceiro(): string {
    let codigo = LETRAS[Math.floor(Math.random() * LETRAS.length)];
    for (let i = 0; i < 3; i++) {
        codigo += DIGITOS[Math.floor(Math.random() * DIGITOS.length)];
    }
    return codigo;
}
