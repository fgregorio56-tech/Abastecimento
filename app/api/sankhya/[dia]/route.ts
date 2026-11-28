import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { canView } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ dia: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!canView(user, "ABASTECIMENTO")) {
    return NextResponse.json({ error: "Sem acesso ao módulo Abastecimento." }, { status: 403 });
  }

  const { dia } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return NextResponse.json({ error: "Data inválida." }, { status: 400 });

  const exp = await prisma.sankhyaExport.findUnique({ where: { dia } });
  if (!exp) return NextResponse.json({ error: "Sem arquivo para esse dia." }, { status: 404 });

  return new NextResponse(new Uint8Array(exp.arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="abastecimentos-sankhya-${dia}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
