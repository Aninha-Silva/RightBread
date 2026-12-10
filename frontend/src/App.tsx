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
        <svg className="logo-icone" viewBox="0 0 48 48" fill="none" aria-hidden="true">
          <circle cx="24" cy="24" r="22" fill="#F7B328" opacity="0.15" />
          <ellipse cx="24" cy="30" rx="8" ry="11" fill="#F7B328" />
          <ellipse cx="24" cy="30" rx="4" ry="11" fill="#e8991a" />
          <ellipse cx="16" cy="22" rx="5" ry="9" fill="#F7B328" transform="rotate(-20 16 22)" />
          <ellipse cx="32" cy="22" rx="5" ry="9" fill="#F7B328" transform="rotate(20 32 22)" />
          <ellipse cx="11" cy="18" rx="4" ry="7" fill="#F7B328" transform="rotate(-35 11 18)" />
          <ellipse cx="37" cy="18" rx="4" ry="7" fill="#F7B328" transform="rotate(35 37 18)" />
          <line x1="24" y1="8" x2="24" y2="30" stroke="#c8820a" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <div className="logo-titulo">
          <h1>PãoCerto</h1>
          <p>Sua padaria, no controle</p>
        </div>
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
        {aba === 'previsao' && <PreverSemana irParaVendas={() => setAba('vendas')} />}
      </main>
    </div>
  );
}
