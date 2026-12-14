'use client';
import { createBrowserClient } from '@supabase/ssr';
import { useState } from 'react';

const TIPOS = ['Frente', 'Traseira', 'Lateral esquerda', 'Lateral direita', 'Painel ligado', 'Hodômetro'];

// Reduz a foto no celular e envia direto ao Storage (evita o limite de tamanho da Vercel).
async function reduzir(f: File): Promise<Blob> {
  const img = await createImageBitmap(f);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.8));
}

export default function FotoUpload({ empresaId, ordemId, registrar }: { empresaId: string; ordemId: string; registrar: (fd: FormData) => Promise<void> }) {
  const [msg, setMsg] = useState('');
  async function enviar(e: React.ChangeEvent<HTMLInputElement>, tipo: string) {
    const f = e.target.files?.[0]; if (!f) return;
    setMsg('Enviando…');
    try {
      const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
      const path = `${empresaId}/${ordemId}/${tipo}-${Date.now()}.jpg`;
      const { error } = await sb.storage.from('checkin').upload(path, await reduzir(f), { contentType: 'image/jpeg' });
      if (error) throw error;
      const fd = new FormData(); fd.set('ordem_id', ordemId); fd.set('tipo', tipo); fd.set('path', path);
      await registrar(fd);
      setMsg(`Foto salva: ${tipo}`);
    } catch (err: any) { setMsg('Erro: ' + (err.message ?? 'tente de novo')); }
  }
  return (
    <div>
      <div className="grid3">
        {TIPOS.map((t) => (
          <label key={t} className="foto">
            {t}
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => enviar(e, t)} />
          </label>
        ))}
      </div>
      <p className="s" role="status">{msg}</p>
    </div>
  );
}
