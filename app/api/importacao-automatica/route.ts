import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { importarAutomatico } from "@/lib/importAutomatico";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const num = z.number().nullable().optional();
const txt = z.string().max(300).nullable().optional();
const Corpo = z.object({
  arquivo: z.string().min(1).max(300),
  linhas: z.array(z.object({
    codigo: z.string().min(2).max(40),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
    placa: z.string().max(40),
    motorista: txt, produto: txt, servico: txt, origem: txt, posto: txt,
    litros: num, valorLitro: num, valorTotal: num, km: num,
  })).max(5000),
});

/**
 * Recebe, do script que roda no PC (relatorios-abastecimento\atualizar-site.ps1), os abastecimentos de um
 * relatório baixado do Ticket Log ou do Sankhya e importa só o que ainda não está no Portal
 * (regras em lib/importAutomatico.ts). Protegido pela chave IMPORT_TOKEN.
 */
export async function POST(request: NextRequest) {
  const token = process.env.IMPORT_TOKEN;
  if (!token || request.headers.get("authorization") !== `Bearer ${token}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const corpo = Corpo.safeParse(await request.json().catch(() => null));
  if (!corpo.success) {
    return NextResponse.json({ error: "Formato inválido.", detalhes: corpo.error.issues.slice(0, 5) }, { status: 400 });
  }
  const resultado = await importarAutomatico(corpo.data.arquivo, corpo.data.linhas);
  if (resultado.novos || resultado.vinculados || resultado.rastrosNovos) {
    for (const p of ["/", "/dashboard", "/abastecimentos", "/veiculos", "/pendencias", "/importar", "/ticket-log"]) revalidatePath(p);
  }
  return NextResponse.json(resultado);
}
