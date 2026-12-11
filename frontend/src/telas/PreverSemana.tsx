import { useCallback, useEffect, useState } from 'react';
import { api, type BasePrevisao, type Previsao } from '../api';
import { moeda } from '../formato';

type Efeito = 'nenhum' | 'aumenta' | 'reduz';

const MENOS = '\u2212';

const ROTULO_CONFIANCA: Record<string, string> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
};

function arredondar(n: number): number {
  return n >= 0 ? Math.round(n) : -Math.round(-n);
}

function formatarPrevia(sinal: string, pct: number, unidades: number, base: number): string {
  return `${sinal}${pct}% \u2248 ${sinal}${unidades} un (base ${base})`;
}

function formatarVariacao(pct: number, un: number): string {
  const sp = pct > 0 ? '+' : pct < 0 ? MENOS : '';
  const su = un > 0 ? '+' : un < 0 ? MENOS : '';
  return `${sp}${Math.abs(pct)}% (${su}${Math.abs(un)} un)`;
}

function formatarSemana(semanaIso: string): string {
  const m = /^(\d{4})-W(\d+)$/.exec(semanaIso);
  return m ? `Semana ${Number(m[2])} de ${m[1]}` : semanaIso;
}

type Props = { irParaVendas: () => void };

export function PreverSemana({ irParaVendas }: Props) {
  const [base, setBase] = useState<BasePrevisao | null>(null);
  const [erroBase, setErroBase] = useState('');
  const [carregandoBase, setCarregandoBase] = useState(true);

  const [descricao, setDescricao] = useState('');
  const [efeito, setEfeito] = useState<Efeito>('nenhum');
  const [percentual, setPercentual] = useState('');

  const [previsao, setPrevisao] = useState<Previsao | null>(null);
  const [erroGeracao, setErroGeracao] = useState('');
  const [gerando, setGerando] = useState(false);

  const [erroAprovacao, setErroAprovacao] = useState('');
  const [aprovando, setAprovando] = useState(false);

  const carregarBase = useCallback(() => {
    setCarregandoBase(true);
    setErroBase('');
    api
      .buscarBase()
      .then(setBase)
      .catch((e: Error) => setErroBase(e.message))
      .finally(() => setCarregandoBase(false));
  }, []);

  useEffect(() => {
    carregarBase();
  }, [carregarBase]);

  const limiteMax = efeito === 'aumenta' ? 200 : 90;
  // /^\d+$/ rejects floats ("10.5"), scientific notation ("1e2") and non-digits
  const percentualValido =
    efeito !== 'nenhum' &&
    /^\d+$/.test(percentual) &&
    Number(percentual) >= 1 &&
    Number(percentual) <= limiteMax;
  const percentualInvalido = efeito !== 'nenhum' && percentual !== '' && !percentualValido;
  const pct = Number(percentual);

  const previewAtiva = percentualValido;
  const sinal = efeito === 'aumenta' ? '+' : MENOS;

  const historicoBloqueado =
    !carregandoBase && !erroBase && base !== null && !base.historico_suficiente;

  function trocarEfeito(novoEfeito: Efeito) {
    setEfeito(novoEfeito);
    setPercentual('');
  }

  async function gerarPrevisao() {
    if (percentualInvalido) return;
    setGerando(true);
    setErroGeracao('');
    setPrevisao(null);
    setErroAprovacao('');
    try {
      const eventoPayload: { descricao?: string; efeito?: string; percentual?: number } = {};
      if (descricao.trim()) eventoPayload.descricao = descricao.trim();
      if (efeito !== 'nenhum') {
        eventoPayload.efeito = efeito;
        if (percentualValido) eventoPayload.percentual = pct;
      }
      const resultado = await api.gerarPrevisao(eventoPayload);
      setPrevisao(resultado);
    } catch (e) {
      setErroGeracao((e as Error).message);
    } finally {
      setGerando(false);
    }
  }

  async function aprovarPlano() {
    if (!previsao) return;
    const idAprovado = previsao.previsao_id;
    setAprovando(true);
    setErroAprovacao('');
    try {
      await api.aprovarPrevisao(idAprovado);
      // functional update: only mark approved if the visible forecast is still the one we approved
      setPrevisao((p) => (p?.previsao_id === idAprovado ? { ...p, status: 'aprovado' } : p));
    } catch (e) {
      setErroAprovacao((e as Error).message);
    } finally {
      setAprovando(false);
    }
  }

  return (
    <section>
      <div className="secao-cabecalho">
        <h2>
          <span aria-hidden="true">📊</span> Previsão da próxima semana
        </h2>
        <p>Informe um evento, veja a prévia e gere a previsão.</p>
      </div>

      {/* Bloco 1 — Evento */}
      <div className="cartao">
        <h3>
          <span className="bloco-numero">1.</span> Evento da semana
          <span className="bloco-opcional">(opcional)</span>
        </h3>

        <div className="campo">
          <label htmlFor="descricao">Descrição</label>
          <div className="campo-textarea">
            <textarea
              id="descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              maxLength={200}
              placeholder="Ex.: Semana do Dia das Crianças na escola da região."
              rows={2}
            />
            <span className="contador" aria-live="polite">
              {descricao.length} / 200
            </span>
          </div>
        </div>

        <div className="campo">
          <label>Efeito</label>
          <div className="radio-group" role="radiogroup" aria-label="Efeito do evento">
            {(['nenhum', 'aumenta', 'reduz'] as Efeito[]).map((op) => (
              <label key={op} className="radio-opcao">
                <input
                  type="radio"
                  name="efeito"
                  value={op}
                  checked={efeito === op}
                  onChange={() => trocarEfeito(op)}
                />
                {op.charAt(0).toUpperCase() + op.slice(1)}
              </label>
            ))}
          </div>
        </div>

        <div className="campo">
          <label htmlFor="percentual">Percentual</label>
          <div className="campo-sufixo">
            <input
              id="percentual"
              type="number"
              min="1"
              max={limiteMax}
              value={percentual}
              onChange={(e) => setPercentual(e.target.value)}
              inputMode="numeric"
              placeholder={efeito === 'nenhum' ? '—' : `1 a ${limiteMax}`}
              disabled={efeito === 'nenhum'}
              aria-disabled={efeito === 'nenhum'}
            />
            <span className="sufixo">%</span>
          </div>
          {percentualInvalido && (
            <p className="erro-campo" role="alert">
              Informe um número inteiro entre 1 e {limiteMax}.
            </p>
          )}
        </div>
      </div>

      {/* Erro da base — fora do bloco de prévia para aparecer com efeito=nenhum */}
      {!carregandoBase && erroBase && (
        <div className="caixa-erro" role="alert">
          <p className="erro-titulo">Erro ao carregar dados</p>
          <p className="erro-msg">{erroBase}</p>
          <button type="button" onClick={carregarBase}>
            Tentar de novo
          </button>
        </div>
      )}

      {/* Bloco 2 — Prévia */}
      {previewAtiva && (
        <div className="previa-evento">
          <div className="previa-titulo">
            <span aria-hidden="true">👓</span> Prévia do evento
          </div>
          <p className="previa-aviso">
            A prévia supõe o mesmo efeito ({sinal}
            {pct}%) em todos os produtos. A previsão final pode distribuir de outra forma.
          </p>

          {carregandoBase && (
            <p role="status">
              <span className="spinner spinner-verde" aria-hidden="true" /> Calculando…
            </p>
          )}

          {!carregandoBase && !erroBase && base && base.itens.length === 0 && (
            <p className="aviso">
              Sem dados de vendas para calcular a prévia.{' '}
              <button type="button" className="link" onClick={irParaVendas}>
                Registre as vendas
              </button>{' '}
              e tente de novo.
            </p>
          )}

          {!carregandoBase && !erroBase && base && base.itens.length > 0 && (
            <ul className="lista-previa" aria-label="Prévia por produto">
              {base.itens.map((item) => {
                const unidades = arredondar((item.base_semana * pct) / 100);
                return (
                  <li key={item.produto_id}>
                    <span>{item.produto}:</span>
                    <span>{formatarPrevia(sinal, pct, unidades, item.base_semana)}</span>
                  </li>
                );
              })}
              <li className="total-previa" aria-label="Total">
                Total:{' '}
                {formatarPrevia(
                  sinal,
                  pct,
                  arredondar((base.totais.base * pct) / 100),
                  base.totais.base,
                )}
              </li>
            </ul>
          )}
        </div>
      )}

      {/* Bloco 3 — Gerar */}
      {historicoBloqueado && base && (
        <div className="caixa-info" role="status">
          <span aria-hidden="true">ℹ</span>
          <span>
            Histórico insuficiente: {base.dias_com_registro} de 7 dias necessários com registro
            nos últimos 30 dias.{' '}
            <button type="button" className="link" onClick={irParaVendas}>
              Registre as vendas
            </button>
            .
          </span>
        </div>
      )}

      {erroGeracao && (
        <div className="caixa-erro" role="alert">
          <p className="erro-titulo">⚠ Erro ao gerar previsão</p>
          <p className="erro-msg">{erroGeracao}</p>
          <button type="button" onClick={gerarPrevisao}>
            Tentar de novo
          </button>
        </div>
      )}

      <button
        type="button"
        className="primario"
        onClick={gerarPrevisao}
        disabled={gerando || carregandoBase || historicoBloqueado || percentualInvalido || aprovando}
        aria-busy={gerando}
        style={{ marginBottom: '1rem' }}
      >
        {gerando ? (
          <>
            <span className="spinner" aria-hidden="true" /> Gerando previsão…
          </>
        ) : (
          '✦ Gerar Previsão'
        )}
      </button>

      {/* Bloco 4 — Resultado */}
      {previsao && (
        <div style={{ marginBottom: '1rem' }}>
          <h3>Resultado da previsão</h3>

          <div className="resultado-cabecalho">
            <span
              className={
                previsao.status === 'aprovado' ? 'badge badge-aprovado' : 'badge badge-pendente'
              }
            >
              {previsao.status === 'aprovado' ? '✓ Aprovado' : 'Pendente'}
            </span>
            {previsao.confianca_geral && (
              <span className="badge badge-confianca">
                Confiança geral: {ROTULO_CONFIANCA[previsao.confianca_geral]}
              </span>
            )}
            <span className="resultado-evento">
              {formatarSemana(previsao.semana_alvo)}
              {previsao.evento.descricao && ` · ${previsao.evento.descricao}`}
            </span>
          </div>

          <div className="tabela-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th className="num">Base</th>
                  <th className="num">Variação</th>
                  <th className="num">Sugerido</th>
                  <th className="num">Custo (R$)</th>
                  <th className="num">Receita potencial (R$)</th>
                  <th>Justificativa</th>
                </tr>
              </thead>
              <tbody>
                {previsao.itens.map((item) => (
                  <tr key={item.produto_id}>
                    <td>{item.produto}</td>
                    <td className="num">{item.base_semana}</td>
                    <td className="num">
                      {formatarVariacao(item.variacao_percentual, item.variacao_unidades)}
                    </td>
                    <td className="num">{item.quantidade_sugerida}</td>
                    <td className="num">{moeda(item.custo_estimado)}</td>
                    <td className="num">{moeda(item.receita_potencial)}</td>
                    <td>{item.justificativa ?? '—'}</td>
                  </tr>
                ))}
                <tr className="linha-total">
                  <td>Total</td>
                  <td className="num">{previsao.totais.base}</td>
                  <td className="num">
                    {formatarVariacao(
                      previsao.totais.variacao_percentual,
                      previsao.totais.variacao_unidades,
                    )}
                  </td>
                  <td className="num">{previsao.totais.sugerido}</td>
                  <td className="num">{moeda(previsao.totais.custo_estimado)}</td>
                  <td className="num">{moeda(previsao.totais.receita_potencial)}</td>
                  <td>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bloco 5 — Aprovar */}
      {previsao && previsao.status !== 'aprovado' && (
        <>
          {erroAprovacao && (
            <div className="caixa-erro" role="alert">
              <p className="erro-titulo">Erro ao aprovar</p>
              <p className="erro-msg">{erroAprovacao}</p>
              <button type="button" onClick={aprovarPlano}>
                Tentar de novo
              </button>
            </div>
          )}
          <button
            type="button"
            className="primario"
            onClick={aprovarPlano}
            disabled={aprovando}
            aria-busy={aprovando}
          >
            {aprovando ? (
              <>
                <span className="spinner" aria-hidden="true" /> Aprovando…
              </>
            ) : (
              '✓ Aprovar Plano'
            )}
          </button>
        </>
      )}

      {previsao?.status === 'aprovado' && (
        <div className="plano-aprovado" role="status">
          <span aria-hidden="true">✓</span> Plano aprovado com sucesso!
        </div>
      )}
    </section>
  );
}
