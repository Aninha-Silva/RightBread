import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ErroDeApi, type BasePrevisao } from '../api';

type Efeito = 'nenhum' | 'aumenta' | 'reduz';

// sinal tipográfico (U+2212) para redução
const MENOS = '\u2212';

function arredondar(n: number): number {
  return n >= 0 ? Math.round(n) : -Math.round(-n);
}

function formatarPrevia(sinal: string, pct: number, unidades: number, base: number): string {
  return `${sinal}${pct}% \u2248 ${sinal}${unidades} un (base ${base})`;
}

type Props = { irParaVendas: () => void };

export function PreverSemana({ irParaVendas }: Props) {
  const [base, setBase] = useState<BasePrevisao | null>(null);
  const [erroBase, setErroBase] = useState('');
  const [codigoErroBase, setCodigoErroBase] = useState<string | undefined>(undefined);
  const [carregandoBase, setCarregandoBase] = useState(true);

  const [descricao, setDescricao] = useState('');
  const [efeito, setEfeito] = useState<Efeito>('nenhum');
  const [percentual, setPercentual] = useState('');

  // Generation counter: ignores .then/.catch/.finally from non-latest requests (StrictMode safe).
  const latestRef = useRef(0);

  const carregarBase = useCallback(() => {
    const id = ++latestRef.current;
    setCarregandoBase(true);
    setErroBase('');
    setCodigoErroBase(undefined);
    api
      .buscarBase()
      .then((data) => {
        if (id === latestRef.current) setBase(data);
      })
      .catch((e: Error) => {
        if (id === latestRef.current) {
          setErroBase(e.message);
          setCodigoErroBase(e instanceof ErroDeApi ? e.codigo : undefined);
        }
      })
      .finally(() => {
        if (id === latestRef.current) setCarregandoBase(false);
      });
  }, []);

  useEffect(() => {
    carregarBase();
  }, [carregarBase]);

  const limiteMax = efeito === 'aumenta' ? 200 : 90;
  // /^\d+$/ rejects floats ("1.5"), scientific notation ("1e2") and non-digits ("abc").
  const percentualValido =
    efeito !== 'nenhum' &&
    /^\d+$/.test(percentual) &&
    Number(percentual) >= 1 &&
    Number(percentual) <= limiteMax;
  const percentualInvalido = efeito !== 'nenhum' && percentual !== '' && !percentualValido;
  const pct = Number(percentual);

  const previewAtiva = percentualValido;
  const sinal = efeito === 'aumenta' ? '+' : MENOS;

  function trocarEfeito(novoEfeito: Efeito) {
    setEfeito(novoEfeito);
    setPercentual('');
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

          {!carregandoBase && erroBase && codigoErroBase === 'historico_insuficiente' && (
            <div className="caixa-aviso" role="alert">
              <p>Histórico insuficiente para calcular a prévia.</p>
              <button type="button" className="link" onClick={irParaVendas}>
                Registre as vendas
              </button>
            </div>
          )}

          {!carregandoBase && erroBase && codigoErroBase !== 'historico_insuficiente' && (
            <div className="caixa-erro" role="alert">
              <p className="erro-titulo">Erro ao carregar dados</p>
              <p className="erro-msg">{erroBase}</p>
              <button type="button" onClick={carregarBase}>
                Tentar de novo
              </button>
            </div>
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
    </section>
  );
}
