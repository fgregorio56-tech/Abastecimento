import { NextRequest, NextResponse } from "next/server";
import { exportarDiaSankhya } from "@/lib/sankhya";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Roda em São Paulo: o servidor do Sankhya não responde a acessos de fora do Brasil.
export const preferredRegion = "gru1";

/**
 * Chamado de hora em hora (8h–17h, Brasília) pelo agendamento do GitHub
 * (.github/workflows/sankhya-hora-em-hora.yml). Protegido pelo CRON_SECRET.
 */
async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }
  const resultado = await exportarDiaSankhya();
  return NextResponse.json(resultado, { status: resultado.ok ? 200 : 502 });
}

export const GET = handle;
export const POST = handle;
