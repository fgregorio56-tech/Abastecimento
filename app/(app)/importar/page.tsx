import { requireModule } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { formatPlaca } from "@/lib/placa";
import { UploadForm } from "./UploadForm";

const NOME_CAMPO: Record<string, string> = {
  placaTexto: "Placa", data: "Data", km: "KM", litros: "Litros", valorLitro: "R$/litro", valorTotal: "Valor total",
  posto: "Posto", combustivel: "Combustível", origem: "Origem", motorista: "Motorista",
};
const quando = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function ImportarPage() {
  await requireModule("ABASTECIMENTO", "EDITOR");
  const [lotes, totalDivergencias, divergencias] = await Promise.all([
    prisma.importBatch.findMany({
      where: { fileName: { startsWith: "[automático]" } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.importDivergencia.count(),
    prisma.importDivergencia.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { fuelRecord: { select: { placaTexto: true, data: true } } },
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Importar abastecimentos</h1>
        <p className="text-sm text-slate-500">
          Envie a planilha da base de abastecimentos. As colunas são reconhecidas
          automaticamente pelo nome (placa, data, km, litros, valor, posto, combustível,
          motorista, marca, modelo, ano).
        </p>
      </div>

      <div className="max-w-xl rounded-xl border border-brand-100 bg-white p-6">
        <UploadForm />
      </div>

      <div className="max-w-xl rounded-xl border border-brand-100 bg-slate-50 p-4 text-sm text-slate-600">
        <p className="font-medium text-slate-800">Dicas para uma boa importação</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>A primeira linha da planilha deve conter os nomes das colunas.</li>
          <li>
            Colunas obrigatórias: <strong>placa</strong>, <strong>data</strong>,{" "}
            <strong>km</strong> e <strong>litros</strong>.
          </li>
          <li>Veículos novos (placas não cadastradas) são criados automaticamente.</li>
          <li>
            Depois de importar, os registros com erro (placa, data, km ou litragem
            inválidos) ficam sinalizados na tela de Abastecimentos para correção.
          </li>
        </ul>
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Importação automática</h2>
          <p className="text-sm text-slate-500">
            A cada hora, os relatórios baixados do Ticket Log e do Sankhya entram aqui sozinhos. Só entra o que é
            novo: cada abastecimento é reconhecido pelo código do sistema de origem, e os que já existem não são
            duplicados nem alterados.
          </p>
        </div>
        <div className="overflow-auto rounded-xl border border-brand-100 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2">Quando</th>
                <th className="px-3 py-2">Arquivo</th>
                <th className="px-3 py-2 text-right">Novos</th>
                <th className="px-3 py-2 text-right">Com pendência</th>
              </tr>
            </thead>
            <tbody>
              {lotes.length === 0 && (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">Nenhum abastecimento novo importado automaticamente ainda.</td></tr>
              )}
              {lotes.map((l) => (
                <tr key={l.id} className="border-b border-slate-100">
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">{quando(l.createdAt)}</td>
                  <td className="px-3 py-2 text-slate-700">{l.fileName.replace("[automático] ", "")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.totalRows}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{l.errorRows}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="divergencias" className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Divergências {totalDivergencias > 0 && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm font-semibold text-amber-800">{totalDivergencias}</span>}
          </h2>
          <p className="text-sm text-slate-500">
            Abastecimentos que já estavam no Portal (importados ou corrigidos) e chegaram de novo num relatório com
            algum valor diferente. O Portal <strong>não</strong> foi alterado: vale o valor em negrito. Para usar o
            valor do relatório, corrija o abastecimento na tela de Abastecimentos.
          </p>
        </div>
        <div className="max-h-[60vh] overflow-auto rounded-xl border border-brand-100 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-brand-100 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="sticky top-0 bg-slate-50 px-3 py-2">Detectado em</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2">Abastecimento</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2">Campo</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 text-right">No Portal (mantido)</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2 text-right">No relatório</th>
                <th className="sticky top-0 bg-slate-50 px-3 py-2">Relatório</th>
              </tr>
            </thead>
            <tbody>
              {divergencias.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Nenhuma divergência até agora.</td></tr>
              )}
              {divergencias.map((d) => (
                <tr key={d.id} className="border-b border-slate-100">
                  <td className="whitespace-nowrap px-3 py-2 text-slate-500">{quando(d.createdAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="font-medium text-slate-800">{formatPlaca(d.fuelRecord.placaTexto)}</span>{" "}
                    <span className="text-slate-500">{d.fuelRecord.data?.toISOString().slice(0, 10).split("-").reverse().join("/")}</span>{" "}
                    <span className="text-xs text-slate-400">{d.codigoExterno.startsWith("T") ? "Ticket Log" : "Sankhya"}</span>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{NOME_CAMPO[d.campo] ?? d.campo}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{d.valorBase || "(vazio)"}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-600">{d.valorArquivo || "(vazio)"}</td>
                  <td className="px-3 py-2 text-xs text-slate-500">{d.arquivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
