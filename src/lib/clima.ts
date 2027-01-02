// Previsão do tempo pela Open-Meteo (gratuita, sem chave).
export async function geocodificar(cidade: string) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cidade)}&count=1&language=pt`, { signal: AbortSignal.timeout(10000) });
  const j: any = await r.json();
  const c = j.results?.[0];
  return c ? { nome: `${c.name}${c.admin1 ? ', ' + c.admin1 : ''}`, lat: Number(c.latitude), lon: Number(c.longitude) } : null;
}

export function resumirClima(j: any): string {
  const d = j?.daily;
  if (!d?.time?.length) return 'Previsão do tempo indisponível.';
  const dias: string[] = d.time, chuva: number[] = d.precipitation_sum ?? [], tmax: number[] = d.temperature_2m_max ?? [], tmin: number[] = d.temperature_2m_min ?? [];
  const chuvosos = dias.filter((_, i) => (chuva[i] ?? 0) >= 5);
  const fortes = dias.filter((_, i) => (chuva[i] ?? 0) >= 20);
  const max = Math.max(...tmax.filter((x) => Number.isFinite(x))), min = Math.min(...tmin.filter((x) => Number.isFinite(x)));
  return `Próximos ${dias.length} dias: ${chuvosos.length} dia(s) com chuva de 5 mm ou mais` + (chuvosos.length ? ` (${chuvosos.slice(0, 5).join(', ')})` : '') +
    `${fortes.length ? `, sendo ${fortes.length} com chuva forte (20 mm ou mais)` : ''}. Temperatura máxima de até ${max.toFixed(0)} °C e mínima de ${min.toFixed(0)} °C.`;
}

export async function climaDaCidade(lat: number, lon: number): Promise<string> {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_sum,temperature_2m_max,temperature_2m_min&timezone=America%2FSao_Paulo&forecast_days=14`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) return 'Previsão do tempo indisponível.';
    return resumirClima(await r.json());
  } catch { return 'Previsão do tempo indisponível.'; }
}
