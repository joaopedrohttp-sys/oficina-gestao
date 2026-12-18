import { XMLParser } from 'fast-xml-parser';

export type ItemXml = { codigo: string; descricao: string; ncm: string; cfop: string; qtd: number; vl_unit: number; vl_total: number; icms: number; ipi: number; st: number; pis: number; cofins: number; frete: number; desconto: number };
export type NotaXml = { chave: string; numero: string; serie: string; emissao: string; fornecedor: string; cnpj: string; total: number; icms: number; ipi: number; st: number; pis: number; cofins: number; frete: number; duplicatas: { numero: string; vencimento: string; valor: number }[]; itens: ItemXml[] };

const n = (v: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const arr = (v: any) => (v == null ? [] : Array.isArray(v) ? v : [v]);
// Os impostos vêm dentro de um grupo com nome variável (ICMS00, ICMS10, PISAliq...). Pega o primeiro.
const grupo = (g: any) => (g && typeof g === 'object' ? g[Object.keys(g)[0]] ?? {} : {});

export function lerNFe(xml: string): NotaXml {
  const j = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false }).parse(xml);
  const inf = (j.nfeProc?.NFe ?? j.NFe)?.infNFe;
  if (!inf) throw new Error('O arquivo não parece ser o XML de uma NF-e de compra.');
  const ide = inf.ide ?? {}, emit = inf.emit ?? {}, tot = inf.total?.ICMSTot ?? {};
  const chave = String(inf['@_Id'] ?? '').replace(/^NFe/, '') || String(j.nfeProc?.protNFe?.infProt?.chNFe ?? '');
  const itens: ItemXml[] = arr(inf.det).map((d: any) => {
    const pr = d.prod ?? {}, im = d.imposto ?? {}, ic = grupo(im.ICMS);
    return {
      codigo: String(pr.cProd ?? ''), descricao: String(pr.xProd ?? ''), ncm: String(pr.NCM ?? ''), cfop: String(pr.CFOP ?? ''),
      qtd: n(pr.qCom), vl_unit: n(pr.vUnCom), vl_total: n(pr.vProd),
      icms: n(ic.vICMS), st: n(ic.vICMSST), ipi: n(im.IPI?.IPITrib?.vIPI), pis: n(grupo(im.PIS).vPIS), cofins: n(grupo(im.COFINS).vCOFINS),
      frete: n(pr.vFrete), desconto: n(pr.vDesc),
    };
  });
  // Frete e desconto informados só no total da nota são rateados pelo valor de cada item.
  const base = itens.reduce((a, i) => a + i.vl_total, 0) || 1;
  const ratear = (campo: 'frete' | 'desconto', totalNota: number) => {
    if (totalNota > 0 && itens.every((i) => i[campo] === 0)) itens.forEach((i) => { i[campo] = Math.round((totalNota * i.vl_total / base) * 100) / 100; });
  };
  ratear('frete', n(tot.vFrete)); ratear('desconto', n(tot.vDesc));
  return {
    chave, numero: String(ide.nNF ?? ''), serie: String(ide.serie ?? ''), emissao: String(ide.dhEmi ?? ide.dEmi ?? '').slice(0, 10),
    fornecedor: String(emit.xNome ?? ''), cnpj: String(emit.CNPJ ?? emit.CPF ?? ''),
    total: n(tot.vNF), icms: n(tot.vICMS), ipi: n(tot.vIPI), st: n(tot.vST), pis: n(tot.vPIS), cofins: n(tot.vCOFINS), frete: n(tot.vFrete),
    duplicatas: arr(inf.cobr?.dup).map((d: any) => ({ numero: String(d.nDup ?? ''), vencimento: String(d.dVenc ?? ''), valor: n(d.vDup) })),
    itens,
  };
}

// Mesma regra do banco (função confirmar_nota), para mostrar o custo antes de lançar.
export function custoEstimado(i: ItemXml | any, creditaIcms: boolean, creditaPisCofins: boolean) {
  return (Number(i.vl_total) + Number(i.ipi) + Number(i.st) + Number(i.frete) - Number(i.desconto)
    - (creditaIcms ? Number(i.icms) : 0) - (creditaPisCofins ? Number(i.pis) + Number(i.cofins) : 0)) / Number(i.qtd);
}
