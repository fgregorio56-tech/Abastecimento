import { prisma } from "@/lib/prisma";
import { requireModule } from "@/lib/session";
import { canEdit } from "@/lib/permissions";
import { BuscarAgora } from "./BuscarAgora";

export const dynamic = "force-dynamic";
export const preferredRegion = "gru1";
export const maxDuration = 60;

function fmtDia(dia: string) {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

function fmtHora(d: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export default async function SankhyaPage() {
  const user = await requireModule("ABASTECIMENTO");
  const arquivos = await prisma.sankhyaExport.findMany({
    orderBy: { dia: "desc" },
    take: 60,
    select: { dia: true, linhas: true, execucoes: true, ultimoErro: true, atualizadoEm: true },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sankhya</h1>
          <p className="text-sm text-slate-500">
            Abastecimentos do painel “Acompanhamento Abastecimentos”, buscados de hora em hora das 8h às 17h. Um
            arquivo por dia, sempre com a versão mais recente.
          </p>
        </div>
        {canEdit(user, "ABASTECIMENTO") && <BuscarAgora />}
      </div>

      <div className="overflow-auto rounded-xl border border-brand-100 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-brand-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-2">Dia</th>
              <th className="px-4 py-2 text-right">Abastecimentos</th>
              <th className="px-4 py-2">Última atualização</th>
              <th className="px-4 py-2">Situação</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {arquivos.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                  Nenhuma busca ainda.
                </td>
              </tr>
            )}
            {arquivos.map((a) => (
              <tr key={a.dia} className="border-t border-brand-50">
                <td className="px-4 py-2 font-medium">{fmtDia(a.dia)}</td>
                <td className="px-4 py-2 text-right">{a.linhas}</td>
                <td className="px-4 py-2">{fmtHora(a.atualizadoEm)}</td>
                <td className="px-4 py-2">
                  {a.ultimoErro ? (
                    <span className="text-red-700" title={a.ultimoErro}>
                      Falhou na última tentativa: {a.ultimoErro.slice(0, 120)}
                    </span>
                  ) : (
                    <span className="text-emerald-700">OK ({a.execucoes} busca(s))</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right">
                  <a href={`/api/sankhya/${a.dia}`} className="font-semibold text-brand-700 hover:underline">
                    Baixar XLS
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
