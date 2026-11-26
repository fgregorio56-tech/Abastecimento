import { contaParaMedia } from "@/lib/roles";

export interface MetricRecord {
  id: string;
  vehicleId: string;
  placa: string;
  marca: string | null;
  modelo: string | null;
  anoModelo: number | null;
  data: Date;
  km: number;
  litros: number;
  combustivel: string;
  origem: string;
  valorTotal: number | null;
}

export interface VehicleAgg {
  vehicleId: string;
  placa: string;
  marca: string | null;
  modelo: string | null;
  anoModelo: number | null;
  kmRodado: number;
  litrosTotal: number;
  litrosConsumo: number;
  media: number | null;
  registros: number;
}

export interface MonthAgg {
  mes: string;
  kmRodado: number;
  litrosTotal: number;
  litrosConsumo: number;
  media: number | null;
}

export interface FleetMetrics {
  kmRodado: number;
  litrosTotal: number;
  litrosConsumo: number;
  litrosInterno: number;
  litrosExterno: number;
  valorTotal: number;
  media: number | null;
  registros: number;
  outrosProdutosLitros: number;
  outrosProdutosValor: number;
  outrosProdutosRegistros: number;
}

export function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Calcula, por veículo, o delta de KM e os litros "de consumo" (atribuídos
 * ao intervalo entre dois abastecimentos consecutivos) considerando todo o
 * histórico do veículo — não apenas o período filtrado. Isso garante que um
 * abastecimento no início do período filtrado ainda tenha seu KM anterior
 * de referência. O primeiro abastecimento de cada veículo nunca tem delta
 * (não há referência anterior), mas seus litros ainda contam no total
 * abastecido. Registros de "outros produtos" (Arla, lubrificante) nunca
 * geram delta de KM nem entram no denominador da média — apenas somam no
 * total de litros/valor desses produtos, à parte.
 */
interface Delta {
  record: MetricRecord;
  kmRodado: number;
  litrosConsumo: number;
}

function computeDeltas(allRecords: MetricRecord[]): Delta[] {
  const byVehicle = new Map<string, MetricRecord[]>();
  for (const r of allRecords) {
    if (!byVehicle.has(r.vehicleId)) byVehicle.set(r.vehicleId, []);
    byVehicle.get(r.vehicleId)!.push(r);
  }

  const deltas: Delta[] = [];
  for (const records of byVehicle.values()) {
    const sorted = [...records].sort((a, b) => a.data.getTime() - b.data.getTime());
    let previousComKm: MetricRecord | null = null;
    for (const record of sorted) {
      if (!contaParaMedia(record.combustivel)) {
        deltas.push({ record, kmRodado: 0, litrosConsumo: 0 });
        continue;
      }
      if (!previousComKm) {
        deltas.push({ record, kmRodado: 0, litrosConsumo: 0 });
      } else {
        const raw = record.km - previousComKm.km;
        deltas.push({ record, kmRodado: raw > 0 ? raw : 0, litrosConsumo: record.litros });
      }
      previousComKm = record;
    }
  }
  return deltas;
}

export interface RecordDelta {
  kmAnterior: number | null;
  kmRodado: number | null;
  media: number | null;
}

/** Campos mínimos necessários pra montar a cadeia de KM por veículo. */
export interface DeltaSourceRecord {
  id: string;
  vehicleId: string;
  data: Date;
  km: number;
  litros: number;
  combustivel: string;
  /** Sobrescrita manual do KM anterior (ver campo Vehicle.metaManual). */
  kmAnteriorManual?: number | null;
}

/**
 * Calcula, por abastecimento, o KM do abastecimento anterior do mesmo
 * veículo, o KM rodado desde então e a média (km/l) daquele abastecimento
 * específico — usando a mesma cadeia (por veículo, ordenada por data,
 * ignorando Arla/lubrificante) que computeDeltas usa para a frota, já que
 * eles não entram no cálculo de km/l. Um usuário pode sobrescrever
 * manualmente o KM anterior de um registro (kmAnteriorManual) quando o
 * histórico no sistema está incompleto (ex.: primeiro abastecimento
 * importado de um veículo que já rodava antes). Precisa receber o
 * histórico completo do veículo, não apenas a página exibida, para que o
 * primeiro registro de uma página ainda tenha referência ao abastecimento
 * anterior real.
 */
export function computeRecordDeltas(allRecords: DeltaSourceRecord[]): Map<string, RecordDelta> {
  const byVehicle = new Map<string, DeltaSourceRecord[]>();
  for (const r of allRecords) {
    if (!byVehicle.has(r.vehicleId)) byVehicle.set(r.vehicleId, []);
    byVehicle.get(r.vehicleId)!.push(r);
  }

  const result = new Map<string, RecordDelta>();
  for (const records of byVehicle.values()) {
    const sorted = [...records].sort((a, b) => a.data.getTime() - b.data.getTime());
    let previousComKm: DeltaSourceRecord | null = null;
    for (const record of sorted) {
      if (!contaParaMedia(record.combustivel)) {
        result.set(record.id, { kmAnterior: record.kmAnteriorManual ?? null, kmRodado: null, media: null });
        continue;
      }
      const kmAnterior = record.kmAnteriorManual ?? previousComKm?.km ?? null;
      if (kmAnterior === null) {
        result.set(record.id, { kmAnterior: null, kmRodado: null, media: null });
      } else {
        const kmRodado = record.km - kmAnterior;
        const media = kmRodado > 0 && record.litros > 0 ? kmRodado / record.litros : null;
        result.set(record.id, { kmAnterior, kmRodado, media });
      }
      previousComKm = record;
    }
  }
  return result;
}

function inPeriod(date: Date, months: Set<string> | null): boolean {
  if (!months) return true;
  return months.has(monthKey(date));
}

function emptyFleet(): FleetMetrics {
  return {
    kmRodado: 0,
    litrosTotal: 0,
    litrosConsumo: 0,
    litrosInterno: 0,
    litrosExterno: 0,
    valorTotal: 0,
    media: null,
    registros: 0,
    outrosProdutosLitros: 0,
    outrosProdutosValor: 0,
    outrosProdutosRegistros: 0,
  };
}

export function computeMetrics(
  allRecords: MetricRecord[],
  months: Set<string> | null,
): { fleet: FleetMetrics; byVehicle: VehicleAgg[]; byMonth: MonthAgg[] } {
  const deltas = computeDeltas(allRecords).filter((d) => inPeriod(d.record.data, months));

  const vehicleMap = new Map<string, VehicleAgg>();
  const monthMap = new Map<string, MonthAgg>();
  const fleet = emptyFleet();

  for (const d of deltas) {
    const { record } = d;

    if (!contaParaMedia(record.combustivel)) {
      fleet.outrosProdutosLitros += record.litros;
      fleet.outrosProdutosValor += record.valorTotal ?? 0;
      fleet.outrosProdutosRegistros += 1;
      continue;
    }

    const vKey = record.vehicleId;
    if (!vehicleMap.has(vKey)) {
      vehicleMap.set(vKey, {
        vehicleId: record.vehicleId,
        placa: record.placa,
        marca: record.marca,
        modelo: record.modelo,
        anoModelo: record.anoModelo,
        kmRodado: 0,
        litrosTotal: 0,
        litrosConsumo: 0,
        media: null,
        registros: 0,
      });
    }
    const v = vehicleMap.get(vKey)!;
    v.kmRodado += d.kmRodado;
    v.litrosTotal += record.litros;
    v.litrosConsumo += d.litrosConsumo;
    v.registros += 1;

    const mKey = monthKey(record.data);
    if (!monthMap.has(mKey)) {
      monthMap.set(mKey, { mes: mKey, kmRodado: 0, litrosTotal: 0, litrosConsumo: 0, media: null });
    }
    const m = monthMap.get(mKey)!;
    m.kmRodado += d.kmRodado;
    m.litrosTotal += record.litros;
    m.litrosConsumo += d.litrosConsumo;

    fleet.kmRodado += d.kmRodado;
    fleet.litrosTotal += record.litros;
    fleet.litrosConsumo += d.litrosConsumo;
    fleet.valorTotal += record.valorTotal ?? 0;
    fleet.registros += 1;
    if (record.origem === "INTERNO") fleet.litrosInterno += record.litros;
    else fleet.litrosExterno += record.litros;
  }

  for (const v of vehicleMap.values()) {
    v.media = v.litrosConsumo > 0 ? v.kmRodado / v.litrosConsumo : null;
  }
  for (const m of monthMap.values()) {
    m.media = m.litrosConsumo > 0 ? m.kmRodado / m.litrosConsumo : null;
  }
  fleet.media = fleet.litrosConsumo > 0 ? fleet.kmRodado / fleet.litrosConsumo : null;

  const byVehicle = [...vehicleMap.values()].sort((a, b) => a.placa.localeCompare(b.placa));
  const byMonth = [...monthMap.values()].sort((a, b) => a.mes.localeCompare(b.mes));

  return { fleet, byVehicle, byMonth };
}

export function availableMonths(allRecords: MetricRecord[]): string[] {
  const set = new Set(allRecords.map((r) => monthKey(r.data)));
  return [...set].sort();
}

/**
 * Data do abastecimento mais recente do conjunto — serve de "hoje" de
 * referência pro painel de KM rodado por período civil quando os dados do
 * sistema estão atrasados em relação ao relógio real (ex.: a frota ainda
 * não tem nenhum lançamento este mês/semana, mas teve bastante movimento no
 * mês anterior): sem isso, "Este mês"/"Esta semana" ficam sempre zerados e
 * parecem quebrados assim que passa alguns dias sem lançamento novo.
 */
export function mostRecentDate(records: { data: Date }[]): Date | null {
  return records.reduce<Date | null>((max, r) => (max === null || r.data > max ? r.data : max), null);
}

const MIN_REGISTROS_RANKING = 2;

export function ranking(byVehicle: VehicleAgg[], limit = 5) {
  const elegiveis = byVehicle.filter(
    (v) => v.media !== null && v.registros >= MIN_REGISTROS_RANKING,
  );
  const melhores = [...elegiveis].sort((a, b) => (b.media ?? 0) - (a.media ?? 0)).slice(0, limit);
  const piores = [...elegiveis].sort((a, b) => (a.media ?? 0) - (b.media ?? 0)).slice(0, limit);
  return { melhores, piores };
}

export interface CivilPeriodTotals {
  hoje: number;
  semana: number;
  mes: number;
  ano: number;
}

function startOfUTCDay(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export interface CivilPeriodBounds {
  hojeInicio: Date;
  semanaInicio: Date;
  mesInicio: Date;
  anoInicio: Date;
}

/**
 * Início de cada período civil (dia/semana/mês/ano), em UTC — usado tanto
 * pra somar o KM rodado nesses períodos (computeCivilPeriodTotals) quanto
 * pra contar, fora daqui, quantas pendências caem dentro de cada um deles.
 */
export function civilPeriodBounds(now = new Date()): CivilPeriodBounds {
  const hojeInicio = startOfUTCDay(now);
  const diaSemana = now.getUTCDay();
  const semanaInicio = new Date(hojeInicio);
  semanaInicio.setUTCDate(semanaInicio.getUTCDate() - diaSemana);
  const mesInicio = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const anoInicio = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  return { hojeInicio, semanaInicio, mesInicio, anoInicio };
}

/**
 * KM rodado por período civil (hoje/semana/mês/ano). Os deltas são sempre
 * calculados a partir do histórico completo do veículo (pra que o primeiro
 * abastecimento de um mês selecionado ainda tenha seu KM anterior correto,
 * igual computeMetrics faz) — mas, se `months` for informado, só entram na
 * soma os abastecimentos que caem dentro do período selecionado no filtro
 * da tela, pra esse painel acompanhar o período escolhido em vez de sempre
 * olhar pro histórico inteiro.
 */
export function computeCivilPeriodTotals(
  allRecords: MetricRecord[],
  now = new Date(),
  months: Set<string> | null = null,
): CivilPeriodTotals {
  const deltas = computeDeltas(allRecords)
    .filter((d) => contaParaMedia(d.record.combustivel))
    .filter((d) => inPeriod(d.record.data, months));
  const { hojeInicio, semanaInicio, mesInicio, anoInicio } = civilPeriodBounds(now);

  const totals: CivilPeriodTotals = { hoje: 0, semana: 0, mes: 0, ano: 0 };
  for (const d of deltas) {
    const t = d.record.data.getTime();
    if (t >= anoInicio.getTime()) totals.ano += d.kmRodado;
    if (t >= mesInicio.getTime()) totals.mes += d.kmRodado;
    if (t >= semanaInicio.getTime()) totals.semana += d.kmRodado;
    if (t >= hojeInicio.getTime()) totals.hoje += d.kmRodado;
  }
  return totals;
}
