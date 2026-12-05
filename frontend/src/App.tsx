import { useState } from 'react';
import { Catalogo } from './telas/Catalogo';
import { PreverSemana } from './telas/PreverSemana';
import { RegistrarVendas } from './telas/RegistrarVendas';

const ABAS = [
  { id: 'catalogo', rotulo: 'Catálogo' },
  { id: 'vendas', rotulo: 'Registrar Vendas' },
  { id: 'previsao', rotulo: 'Prever Próxima Semana' },
] as const;

type IdAba = (typeof ABAS)[number]['id'];

export function App() {
  const [aba, setAba] = useState<IdAba>('catalogo');

  return (
    <div className="app">
      <header>
        <h1>PãoCerto</h1>
      </header>
      <nav role="tablist" aria-label="Seções" className="abas">
        {ABAS.map((a) => (
          <button
            key={a.id}
            role="tab"
            id={`aba-${a.id}`}
            aria-selected={aba === a.id}
            aria-controls="painel"
            className={aba === a.id ? 'aba ativa' : 'aba'}
            onClick={() => setAba(a.id)}
          >
            {a.rotulo}
          </button>
        ))}
      </nav>
      <main id="painel" role="tabpanel" aria-labelledby={`aba-${aba}`}>
        {aba === 'catalogo' && <Catalogo />}
        {aba === 'vendas' && <RegistrarVendas irParaCatalogo={() => setAba('catalogo')} />}
        {aba === 'previsao' && <PreverSemana />}
      </main>
    </div>
  );
}
