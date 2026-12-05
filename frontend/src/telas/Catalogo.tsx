import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../api';
import { lerDinheiro, moeda } from '../formato';
import { useProdutos } from '../useCarregar';

type Campos = { nome?: string; custo?: string; preco?: string };

// Nomes dos campos na API -> nomes dos campos no formulário.
const CAMPO_DA_API: Record<string, keyof Campos> = { nome: 'nome', custo_unitario: 'custo', preco_venda: 'preco' };

export function Catalogo() {
  const { estado, recarregar } = useProdutos();
  const [nome, setNome] = useState('');
  const [custo, setCusto] = useState('');
  const [preco, setPreco] = useState('');
  const [erros, setErros] = useState<Campos>({});
  const [erroGeral, setErroGeral] = useState('');
  const [sucesso, setSucesso] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function cadastrar(e: FormEvent) {
    e.preventDefault();
    setSucesso('');
    setErroGeral('');

    const novosErros: Campos = {};
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) novosErros.nome = 'Informe o nome do produto.';
    else if (nomeLimpo.length > 60) novosErros.nome = 'O nome deve ter no máximo 60 caracteres.';
    const custoNumero = lerDinheiro(custo);
    const precoNumero = lerDinheiro(preco);
    if (Number.isNaN(custoNumero)) novosErros.custo = 'Informe um valor válido, como 3,50.';
    else if (custoNumero > 9999.99) novosErros.custo = 'O custo deve ser no máximo 9.999,99.';
    if (Number.isNaN(precoNumero)) novosErros.preco = 'Informe um valor válido, como 7,00.';
    else if (precoNumero > 9999.99) novosErros.preco = 'O preço deve ser no máximo 9.999,99.';
    setErros(novosErros);
    if (Object.keys(novosErros).length > 0) return;

    setEnviando(true);
    try {
      const criado = await api.criarProduto({ nome: nomeLimpo, custo_unitario: custoNumero, preco_venda: precoNumero });
      setNome('');
      setCusto('');
      setPreco('');
      setSucesso(`"${criado.nome}" cadastrado.`);
      recarregar();
    } catch (erro) {
      const doServidor: Campos = {};
      const campos = (erro as { campos?: Record<string, string> }).campos ?? {};
      for (const [campoApi, mensagem] of Object.entries(campos)) {
        const campo = CAMPO_DA_API[campoApi];
        if (campo) doServidor[campo] = mensagem;
      }
      setErros(doServidor);
      if (Object.keys(doServidor).length === 0) setErroGeral((erro as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section>
      <h2>Catálogo</h2>

      <form onSubmit={cadastrar} noValidate className="cartao">
        <h3>Cadastrar produto</h3>
        <Campo id="nome" rotulo="Nome" erro={erros.nome}>
          <input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoComplete="off"
            aria-invalid={!!erros.nome} aria-describedby={erros.nome ? 'erro-nome' : undefined} />
        </Campo>
        <Campo id="custo" rotulo="Custo unitário (R$)" erro={erros.custo}>
          <input id="custo" value={custo} onChange={(e) => setCusto(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off"
            aria-invalid={!!erros.custo} aria-describedby={erros.custo ? 'erro-custo' : undefined} />
        </Campo>
        <Campo id="preco" rotulo="Preço de venda (R$)" erro={erros.preco}>
          <input id="preco" value={preco} onChange={(e) => setPreco(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off"
            aria-invalid={!!erros.preco} aria-describedby={erros.preco ? 'erro-preco' : undefined} />
        </Campo>
        {erroGeral && <p className="erro" role="alert">{erroGeral}</p>}
        {sucesso && <p className="sucesso" role="status">{sucesso}</p>}
        <button type="submit" className="primario" disabled={enviando}>
          {enviando ? 'Cadastrando…' : 'Cadastrar'}
        </button>
      </form>

      <h3>Produtos</h3>
      {estado.situacao === 'carregando' && <p role="status">Carregando produtos…</p>}
      {estado.situacao === 'erro' && (
        <div className="erro" role="alert">
          <p>{estado.mensagem}</p>
          <button type="button" onClick={recarregar}>Tentar de novo</button>
        </div>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length === 0 && (
        <p className="vazio">Você ainda não tem produtos. Cadastre o primeiro no formulário acima.</p>
      )}
      {estado.situacao === 'pronto' && estado.produtos.length > 0 && (
        <table>
          <thead>
            <tr><th scope="col">Nome</th><th scope="col" className="num">Custo</th><th scope="col" className="num">Preço</th></tr>
          </thead>
          <tbody>
            {estado.produtos.map((p) => (
              <tr key={p.id}>
                <td>{p.nome}</td>
                <td className="num">{moeda(p.custo_unitario)}</td>
                <td className="num">{moeda(p.preco_venda)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Campo(props: { id: string; rotulo: string; erro?: string; children: ReactNode }) {
  return (
    <div className="campo">
      <label htmlFor={props.id}>{props.rotulo}</label>
      {props.children}
      {props.erro && <p className="erro-campo" id={`erro-${props.id}`}>{props.erro}</p>}
    </div>
  );
}
