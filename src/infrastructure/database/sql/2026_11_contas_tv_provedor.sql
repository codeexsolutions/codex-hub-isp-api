-- Código de provedor opcional na conta do synk-tv: quando o cliente final
-- entra com o código do provedor dele (revenda), a conta fica amarrada a
-- esse provedor — aplica o branding dele no app e permite cobrar o provedor
-- pelo volume de clientes gerados, sem precisar mais de chave de ativação
-- manual (ativacoes_tv).
ALTER TABLE contas_tv ADD COLUMN IF NOT EXISTS codigo_provedor_fk INTEGER NULL REFERENCES provedores(codigo_provedor);
CREATE INDEX IF NOT EXISTS idx_contas_tv_provedor ON contas_tv (codigo_provedor_fk);
