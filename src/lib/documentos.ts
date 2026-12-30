/** Validação e normalização de documentos BR / PY / AR. */

export type DocTipo = 'cpf' | 'cnpj' | 'dni_ar' | 'ci_py' | 'ruc_py' | 'cuit_ar' | 'outro';

export const DOC_TIPOS: { value: DocTipo; label: string; pais: string }[] = [
  { value: 'cpf', label: 'CPF (Brasil)', pais: 'BR' },
  { value: 'cnpj', label: 'CNPJ (Brasil)', pais: 'BR' },
  { value: 'dni_ar', label: 'DNI (Argentina)', pais: 'AR' },
  { value: 'cuit_ar', label: 'CUIT (Argentina)', pais: 'AR' },
  { value: 'ci_py', label: 'Cédula de Identidad (Paraguai)', pais: 'PY' },
  { value: 'ruc_py', label: 'RUC (Paraguai)', pais: 'PY' },
  { value: 'outro', label: 'Outro', pais: '' },
];

export function soDigitos(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

/** Detecta tipo provável a partir do número (heurística). */
export function detectarDocTipo(num: string): DocTipo {
  const d = soDigitos(num);
  if (d.length === 11) return 'cpf';
  if (d.length === 14) return 'cnpj';
  // CUIT AR: 11 dígitos com prefixo típico — se já 11 e usuário marcou AR, cuit
  if (d.length >= 6 && d.length <= 8) return 'dni_ar'; // DNI costuma 7–8
  if (d.length >= 4 && d.length <= 8) return 'ci_py';
  return 'outro';
}

export function validarDocumento(tipo: DocTipo, num: string): { ok: boolean; normalizado: string; erro?: string } {
  const raw = String(num || '').trim();
  const d = soDigitos(raw);

  switch (tipo) {
    case 'cpf':
      if (d.length !== 11) return { ok: false, normalizado: d, erro: 'CPF deve ter 11 dígitos' };
      if (!validaCpf(d)) return { ok: false, normalizado: d, erro: 'CPF inválido' };
      return { ok: true, normalizado: d };
    case 'cnpj':
      if (d.length !== 14) return { ok: false, normalizado: d, erro: 'CNPJ deve ter 14 dígitos' };
      return { ok: true, normalizado: d };
    case 'dni_ar':
      if (d.length < 6 || d.length > 9) return { ok: false, normalizado: d, erro: 'DNI argentino: 6 a 9 dígitos' };
      return { ok: true, normalizado: d };
    case 'cuit_ar':
      if (d.length !== 11) return { ok: false, normalizado: d, erro: 'CUIT deve ter 11 dígitos' };
      return { ok: true, normalizado: d };
    case 'ci_py':
      if (d.length < 4 || d.length > 10) return { ok: false, normalizado: d, erro: 'CI paraguaia: informe o número completo' };
      return { ok: true, normalizado: d };
    case 'ruc_py':
      // RUC: base + dígito verificador; aceita 6–10 dígitos
      if (d.length < 5 || d.length > 10) return { ok: false, normalizado: d, erro: 'RUC paraguaio inválido' };
      return { ok: true, normalizado: d };
    default:
      if (!raw) return { ok: false, normalizado: '', erro: 'Documento obrigatório' };
      return { ok: true, normalizado: raw };
  }
}

function validaCpf(cpf: string): boolean {
  if (/^(\d)\1+$/.test(cpf)) return false;
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(cpf[i]) * (10 - i);
  let r = (s * 10) % 11;
  if (r === 10) r = 0;
  if (r !== Number(cpf[9])) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += Number(cpf[i]) * (11 - i);
  r = (s * 10) % 11;
  if (r === 10) r = 0;
  return r === Number(cpf[11 - 1]);
}

export function formatarDocLabel(tipo: string, num?: string | null): string {
  const t = DOC_TIPOS.find((x) => x.value === tipo);
  const label = t?.label ?? tipo;
  return num ? `${label}: ${num}` : label;
}
