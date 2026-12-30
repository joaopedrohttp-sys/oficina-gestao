/**
 * Importação de backup/legado via XML genérico.
 * Formatos aceitos (raiz):
 *  - <oficina> / <backup> / <export> com filhos clientes, veiculos, ordens
 *  - listas: <clientes><cliente>...</cliente></clientes>
 * Campos flexíveis (nome|name, telefone|phone, placa|plate, etc.).
 */

import { XMLParser } from 'fast-xml-parser';
import { detectarDocTipo, type DocTipo } from './documentos';

export type ClienteLegado = {
  nome: string;
  telefone?: string;
  email?: string;
  doc_tipo?: DocTipo;
  doc_num?: string;
  aceita_marketing?: boolean;
  externo_id?: string;
  veiculos?: VeiculoLegado[];
};

export type VeiculoLegado = {
  placa: string;
  marca?: string;
  modelo?: string;
  ano?: number;
  km?: number;
  externo_id?: string;
};

export type OrdemLegado = {
  cliente_nome?: string;
  cliente_doc?: string;
  placa?: string;
  status?: string;
  itens?: { descricao: string; preco: number }[];
  aberta_em?: string;
  externo_id?: string;
};

export type BackupLegado = {
  clientes: ClienteLegado[];
  ordens: OrdemLegado[];
  avisos: string[];
};

const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (v: any) => (v == null ? '' : String(v)).trim();
const num = (v: any) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : undefined;
};

function pick(obj: any, keys: string[]): string {
  if (!obj || typeof obj !== 'object') return '';
  for (const k of keys) {
    if (obj[k] != null && String(obj[k]).trim() !== '') return String(obj[k]).trim();
  }
  // case-insensitive
  const lower = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const k of keys) {
    const v = lower[k.toLowerCase()];
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function parseVeiculo(v: any): VeiculoLegado | null {
  const placa = pick(v, ['placa', 'plate', 'matricula', 'tag']).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!placa) return null;
  return {
    placa,
    marca: pick(v, ['marca', 'brand']) || undefined,
    modelo: pick(v, ['modelo', 'model']) || undefined,
    ano: num(pick(v, ['ano', 'year'])),
    km: num(pick(v, ['km', 'odometro', 'odometer'])),
    externo_id: pick(v, ['id', 'codigo', 'code', 'externo_id']) || undefined,
  };
}

function parseCliente(c: any): ClienteLegado | null {
  const nome = pick(c, ['nome', 'name', 'razao', 'razao_social', 'cliente']);
  if (!nome) return null;
  const doc_num = pick(c, ['doc_num', 'documento', 'cpf', 'cnpj', 'dni', 'ci', 'ruc', 'cuit', 'doc']);
  let doc_tipo = pick(c, ['doc_tipo', 'tipo_doc', 'document_type']).toLowerCase() as DocTipo | '';
  if (!doc_tipo && doc_num) doc_tipo = detectarDocTipo(doc_num);
  if (!doc_tipo) doc_tipo = 'outro';

  const veiculos = arr(c.veiculos?.veiculo ?? c.veiculo ?? c.vehicles?.vehicle ?? c.vehicle)
    .map(parseVeiculo)
    .filter(Boolean) as VeiculoLegado[];

  return {
    nome,
    telefone: pick(c, ['telefone', 'phone', 'celular', 'mobile', 'whatsapp']) || undefined,
    email: pick(c, ['email', 'e-mail', 'mail']) || undefined,
    doc_tipo: doc_tipo as DocTipo,
    doc_num: doc_num || undefined,
    aceita_marketing: /^(1|true|sim|yes)$/i.test(pick(c, ['aceita_marketing', 'marketing', 'lgpd'])),
    externo_id: pick(c, ['id', 'codigo', 'code', 'externo_id']) || undefined,
    veiculos,
  };
}

function parseOrdem(o: any): OrdemLegado | null {
  const itens = arr(o.itens?.item ?? o.item ?? o.items?.item ?? o.servicos?.servico).map((it: any) => ({
    descricao: pick(it, ['descricao', 'description', 'nome', 'servico', 'service']) || 'Item',
    preco: num(pick(it, ['preco', 'price', 'valor', 'value'])) ?? 0,
  }));
  return {
    cliente_nome: pick(o, ['cliente', 'cliente_nome', 'customer', 'nome_cliente']) || undefined,
    cliente_doc: pick(o, ['cliente_doc', 'cpf', 'documento']) || undefined,
    placa: pick(o, ['placa', 'plate']).toUpperCase().replace(/[^A-Z0-9]/g, '') || undefined,
    status: pick(o, ['status', 'situacao']) || 'entregue',
    itens: itens.length ? itens : undefined,
    aberta_em: pick(o, ['aberta_em', 'data', 'date', 'created']) || undefined,
    externo_id: pick(o, ['id', 'numero', 'os', 'codigo']) || undefined,
  };
}

export function lerBackupXml(xml: string): BackupLegado {
  const avisos: string[] = [];
  const j = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    removeNSPrefix: true,
    trimValues: true,
  }).parse(xml);

  const root =
    j.oficina ?? j.backup ?? j.export ?? j.exportacao ?? j.data ?? j.root ?? j;

  if (!root || typeof root !== 'object') {
    throw new Error('XML sem estrutura reconhecida. Use raiz <oficina>, <backup> ou <export>.');
  }

  const clientesRaw = arr(
    root.clientes?.cliente ?? root.cliente ?? root.customers?.customer ?? root.customer
  );
  const clientes = clientesRaw.map(parseCliente).filter(Boolean) as ClienteLegado[];

  // Veículos soltos no root ligados por cliente_id/nome
  const veiculosSoltos = arr(root.veiculos?.veiculo ?? root.veiculo);
  for (const v of veiculosSoltos) {
    const veic = parseVeiculo(v);
    if (!veic) continue;
    const dono = pick(v, ['cliente', 'cliente_nome', 'customer', 'nome_cliente']);
    const doc = pick(v, ['cliente_doc', 'cpf', 'documento']);
    let c = clientes.find(
      (x) =>
        (dono && x.nome.toLowerCase() === dono.toLowerCase()) ||
        (doc && x.doc_num && x.doc_num.replace(/\D/g, '') === doc.replace(/\D/g, ''))
    );
    if (!c && dono) {
      c = { nome: dono, doc_num: doc || undefined, veiculos: [] };
      clientes.push(c);
      avisos.push(`Cliente criado a partir de veículo: ${dono}`);
    }
    if (c) {
      c.veiculos = c.veiculos ?? [];
      c.veiculos.push(veic);
    } else {
      avisos.push(`Veículo ${veic.placa} sem cliente associado — ignorado`);
    }
  }

  const ordensRaw = arr(root.ordens?.ordem ?? root.ordem ?? root.os ?? root.orders?.order);
  const ordens = ordensRaw.map(parseOrdem).filter(Boolean) as OrdemLegado[];

  if (clientes.length === 0 && ordens.length === 0) {
    avisos.push('Nenhum cliente ou OS encontrado no XML.');
  }

  return { clientes, ordens, avisos };
}
