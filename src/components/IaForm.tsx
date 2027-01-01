'use client';
import { useActionState, useState } from 'react';

export type Estado = { texto?: string; erro?: string };

export default function IaForm({ action, children, rotulo }: { action: (prev: Estado, fd: FormData) => Promise<Estado>; children?: React.ReactNode; rotulo: string }) {
  const [estado, enviar, pendente] = useActionState(action, {} as Estado);
  const [copiado, setCopiado] = useState(false);
  return (
    <form action={enviar} className="card">
      {children}
      <button className="btn" disabled={pendente}>{pendente ? 'Gerando…' : rotulo}</button>
      {estado.erro && <p className="err" role="alert">{estado.erro}</p>}
      {estado.texto && (
        <>
          <div style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{estado.texto}</div>
          <p className="s" style={{ marginTop: 8 }}>Rascunho feito por IA. Revise antes de usar.</p>
          <button type="button" className="btn g sm" onClick={async () => { await navigator.clipboard.writeText(estado.texto!); setCopiado(true); setTimeout(() => setCopiado(false), 2000); }}>{copiado ? 'Copiado' : 'Copiar texto'}</button>
        </>
      )}
    </form>
  );
}
