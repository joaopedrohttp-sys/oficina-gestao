// Datas no fuso de Brasília (a Vercel roda em UTC). Argentina e Paraguai usam o mesmo horário hoje.
export const TZ = 'America/Sao_Paulo';
export const hojeISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
export const somaDias = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const paraUTC = (data: string, hora: string) => new Date(`${data}T${hora}:00-03:00`);
export const limitesDia = (iso: string): [Date, Date] => [paraUTC(iso, '00:00'), paraUTC(somaDias(iso, 1), '00:00')];
export const hora = (ts: string | Date) => new Date(ts).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const dataBR = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'long', day: '2-digit', month: 'long' });
