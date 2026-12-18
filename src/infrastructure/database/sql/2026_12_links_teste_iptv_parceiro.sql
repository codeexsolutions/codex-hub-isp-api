-- Cada link de teste pode virar um "parceiro" com código próprio (4
-- caracteres, 1 letra + 3 números — fácil de digitar no controle da TV):
-- quem cria conta no synk-tv com esse código usa o link de teste desse
-- parceiro em vez do padrão, e a conta fica marcada como vinda dele, pra
-- cobrar por volume (valor_mensal).
ALTER TABLE links_teste_iptv ADD COLUMN IF NOT EXISTS codigo_parceiro CHAR(4) UNIQUE;
ALTER TABLE links_teste_iptv ADD COLUMN IF NOT EXISTS valor_mensal NUMERIC(10,2);
ALTER TABLE links_teste_iptv ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ativo'
    CHECK (status IN ('ativo', 'inativo'));

-- Deyler também é parceiro (e é o padrão) — já nasce com código.
UPDATE links_teste_iptv
SET codigo_parceiro = 'D' || lpad((floor(random() * 1000))::text, 3, '0')
WHERE padrao = true AND codigo_parceiro IS NULL;

ALTER TABLE contas_tv ADD COLUMN IF NOT EXISTS codigo_parceiro_fk CHAR(4) NULL REFERENCES links_teste_iptv(codigo_parceiro);
CREATE INDEX IF NOT EXISTS idx_contas_tv_parceiro ON contas_tv (codigo_parceiro_fk);
