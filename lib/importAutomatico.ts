// Importação automática (chamada pelo script do PC a cada hora, ver app/api/importacao-automatica/route.ts).
// Regras, por abastecimento (código de origem "T..." Ticket Log / "S..." Sankhya):
//  - código novo                         -> cria o registro (validado como na importação manual)
//  - código já no Portal e igual         -> ignora (não duplica)
//  - código já no Portal e diferente     -> NÃO altera (vale o que foi importado/corrigido); grava a diferença
//                                           em ImportDivergencia, uma vez por campo/valor
//  - sem código, mas há lançamento antigo do mesmo veículo/dia com litros ou valor iguais (importado antes por
//    planilha ou à mão) -> só liga o código a ele e compara como acima
import { prisma } from "@/lib/prisma";
import { isPlacaValida } from "@/lib/placa";
import { revalidateVehicleRecords, revalidateUnlinkedRecords } from "@/lib/revalidate";
import { logActivity } from "@/lib/activityLog";
import {
  normalizarLinha, diferencas, acharCorrespondente, type LinhaRecebida, type Abastecimento, type Diferenca,
} from "@/lib/importAutomaticoRegras";

export interface ResultadoImportacao {
  arquivo: string;
  recebidas: number;
  novos: number;
  iguais: number;
  vinculados: number; // lançamentos antigos que ganharam o código de origem
  divergentes: number; // abastecimentos com alguma diferença (o registro do Portal foi mantido)
  rastrosNovos: number; // linhas novas no rastro de divergências
  invalidas: number;
}

const CAMPOS_SELECT = {
  id: true, placaTexto: true, data: true, km: true, litros: true, valorLitro: true, valorTotal: true,
  posto: true, combustivel: true, origem: true, motorista: true, codigoExterno: true,
} as const;

export async function importarAutomatico(arquivo: string, linhas: LinhaRecebida[]): Promise<ResultadoImportacao> {
  const r: ResultadoImportacao = { arquivo, recebidas: linhas.length, novos: 0, iguais: 0, vinculados: 0, divergentes: 0, rastrosNovos: 0, invalidas: 0 };

  // normaliza e tira repetidos dentro do próprio arquivo (fica o primeiro)
  const porCodigo = new Map<string, Abastecimento>();
  for (const l of linhas) {
    const codigo = (l.codigo ?? "").trim();
    const a = normalizarLinha(l);
    if (!codigo || !a.data || !a.placaTexto) { r.invalidas++; continue; }
    if (!porCodigo.has(codigo)) porCodigo.set(codigo, a);
  }
  if (porCodigo.size === 0) return r;

  const codigos = [...porCodigo.keys()];
  const existentes = new Map(
    (await prisma.fuelRecord.findMany({ where: { codigoExterno: { in: codigos } }, select: CAMPOS_SELECT }))
      .map((e) => [e.codigoExterno!, e]),
  );

  // candidatos antigos (sem código) dos mesmos veículos, no período do arquivo
  const semCodigo = codigos.filter((c) => !existentes.has(c));
  const datas = semCodigo.map((c) => porCodigo.get(c)!.data!.getTime());
  const antigos = semCodigo.length
    ? await prisma.fuelRecord.findMany({
        where: {
          codigoExterno: null,
          placaTexto: { in: [...new Set(semCodigo.map((c) => porCodigo.get(c)!.placaTexto))] },
          data: { gte: new Date(Math.min(...datas) - 864e5), lte: new Date(Math.max(...datas) + 864e5) },
        },
        select: CAMPOS_SELECT,
      })
    : [];

  const rastros: { fuelRecordId: string; codigoExterno: string; d: Diferenca }[] = [];
  const novos: [string, Abastecimento][] = [];
  const comparar = (id: string, codigo: string, base: Abastecimento, novo: Abastecimento) => {
    const difs = diferencas(base, novo);
    if (difs.length) { r.divergentes++; difs.forEach((d) => rastros.push({ fuelRecordId: id, codigoExterno: codigo, d })); }
    else r.iguais++;
  };

  for (const [codigo, novo] of porCodigo) {
    const atual = existentes.get(codigo);
    if (atual) { comparar(atual.id, codigo, atual, novo); continue; }
    const i = acharCorrespondente(novo, antigos);
    if (i >= 0) {
      const antigo = antigos.splice(i, 1)[0]; // cada lançamento antigo só pode ser ligado a um código
      await prisma.fuelRecord.update({ where: { id: antigo.id }, data: { codigoExterno: codigo } });
      r.vinculados++;
      comparar(antigo.id, codigo, antigo, novo);
      continue;
    }
    novos.push([codigo, novo]);
  }

  if (rastros.length) {
    const criado = await prisma.importDivergencia.createMany({
      data: rastros.map(({ fuelRecordId, codigoExterno, d }) => ({
        fuelRecordId, codigoExterno, campo: d.campo, valorBase: d.valorBase, valorArquivo: d.valorArquivo, arquivo,
      })),
      skipDuplicates: true, // a mesma divergência (código + campo + valor) não é registrada duas vezes
    });
    r.rastrosNovos = criado.count;
  }

  if (novos.length) {
    const batch = await prisma.importBatch.create({ data: { fileName: `[automático] ${arquivo}`, totalRows: novos.length } });
    const veiculos = new Map<string, string>();
    for (const placa of new Set(novos.map(([, a]) => a.placaTexto).filter((p) => isPlacaValida(p)))) {
      const v = await prisma.vehicle.upsert({ where: { placa }, update: {}, create: { placa } });
      veiculos.set(placa, v.id);
    }
    const criados = await prisma.fuelRecord.createMany({
      data: novos.map(([codigo, a]) => ({
        ...a, codigoExterno: codigo, vehicleId: veiculos.get(a.placaTexto) ?? null, importBatchId: batch.id,
        hasError: true, errors: JSON.stringify(["PENDENTE_VALIDACAO"]),
      })),
      skipDuplicates: true, // outra execução ao mesmo tempo já pode ter criado o mesmo código
    });
    r.novos = criados.count;
    for (const id of new Set(veiculos.values())) await revalidateVehicleRecords(id);
    await revalidateUnlinkedRecords(batch.id);
    const errorRows = await prisma.fuelRecord.count({ where: { importBatchId: batch.id, hasError: true } });
    await prisma.importBatch.update({ where: { id: batch.id }, data: { totalRows: r.novos, errorRows } });
  }

  if (r.novos || r.vinculados || r.rastrosNovos) {
    await logActivity(
      "IMPORTACAO",
      `Importação automática de "${arquivo}": ${r.novos} novo(s), ${r.iguais} já existiam, ${r.vinculados} ligado(s) a lançamento antigo, ` +
        `${r.divergentes} com divergência (${r.rastrosNovos} nova(s) no rastro; registros mantidos)`,
    );
  }
  return r;
}
