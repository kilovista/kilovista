// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0
// Generated from validation/openapi/1.0.0/openapi.json. Do not edit.
export type Money = number;

export type CaseReplay = {
  id: string;
  stepMinutes: 15;
  startStep: number;
  endStep: number;
  settings: Array<CaseSetting>;
  goals: Array<CaseGoal>;
  facts: CaseRows;
  choices: Array<CaseChoice>;
};

export type CaseSetting = { key: string; values: Array<number | string> };

export type CaseGoal = { key: string; limit: number; comparison: '<' | '<=' | '>=' };

export type CaseRows = Record<string, Array<number>>;

export type CaseChoice = {
  positions: Array<number>;
  scores: Array<CaseScore>;
  series: CaseRows;
  details: Record<string, number>;
  year: string;
};

export type CaseScore = { value: number; earned: boolean; cause: CaseCause | null };

export type CaseCause = { key: string; step: number; amount: number; subject: number };

export type CaseError = { code: 'case-not-found' };

export type CampaignSeason = 'AUTUMN' | 'WINTER' | 'SPRING' | 'SUMMER';

export type CampaignItem = 'CA' | 'CB' | 'BA' | 'BB' | 'BS' | 'TA' | 'TB' | 'IA' | 'IB';

export type CampaignRound = {
  season: CampaignSeason;
  income: number;
  start: string;
  cars: number;
  pumps: number;
  panels: number;
};

export type CampaignRules = {
  prices: {
    CA: number;
    CB: number;
    BA: number;
    BB: number;
    BS: number;
    TA: number;
    TB: number;
    IA: number;
    IB: number;
  };
  reserve: number;
  spreadFee: number;
  reverseLimit: number;
  nightShares: Array<number>;
  timeZone: string;
  stepMinutes: number;
  draws: Array<'ordinary' | 'cold-or-cloudy' | 'sunny-long-trips'>;
  seasons: Array<CampaignRound>;
  finale: FinaleRules;
  version: '1';
};

export type CampaignTutorial = {
  houseIndex: number;
  start: string;
  timeZone: string;
  stepMinutes: number;
  arrivalStep: number;
  departureStep: number;
  arrivalWh: number;
  needWh: number;
  limitW: number;
  nightStartStep: number;
  dayStartStep: number;
  nightPerKwh: Money;
  dayPerKwh: Money;
  heaterStartStep: number;
  heaterEndStep: number;
  heaterW: number;
  choices: Array<TutorialChoice>;
};

export type TutorialChoice = {
  startStep: number;
  houseW: CampaignTrace;
  carW: CampaignTrace;
  carEnergyWh: CampaignTrace;
  bill: Money;
  departureWh: number;
  peakW: number;
  peakStep: number;
  limitStar: boolean;
  carStar: boolean;
  billStar: boolean;
};

export type CampaignTrace = Array<number>;

export type CampaignChargeTrace = Array<number>;

export type CampaignCharge = {
  A?: CampaignChargeTrace;
  B?: CampaignChargeTrace;
  SUBSTATION?: CampaignChargeTrace;
};

export type CampaignReason = {
  key:
    | 'battery-full'
    | 'battery-limit'
    | 'battery-empty'
    | 'coordination-solar'
    | 'coordination-early'
    | 'inverters';
  site: 'A' | 'B' | 'SUBSTATION';
  step: number;
};

export type CampaignDay = {
  charge: CampaignCharge;
  sites: { A: CampaignTrace; B: CampaignTrace; BLOCK: CampaignTrace; SUBSTATION: CampaignTrace };
  worstSite: 'A' | 'B' | 'BLOCK' | 'SUBSTATION';
  worstStep: number;
  worstRelativeLoading: number;
  carsReady: number;
  carsTotal: number;
  bill: { energy: Money; batteryEnergy: Money; network: Money; lostSolar: Money; total: Money };
  curtailedKwh: number;
};

export type CampaignRisk = 'SAFE' | 'EDGE' | 'OVER';

export type CampaignHardSite = {
  readings: CampaignTrace;
  peak: number;
  step: number;
  risk: CampaignRisk;
};

export type CampaignHardDay = {
  charge: CampaignCharge;
  weather: 'cold-or-cloudy' | 'sunny-long-trips';
  risk: CampaignRisk;
  site: 'A' | 'B' | 'BLOCK' | 'SUBSTATION';
  step: number;
  late: boolean;
  sites: {
    A: CampaignHardSite;
    B: CampaignHardSite;
    BLOCK: CampaignHardSite;
    SUBSTATION: CampaignHardSite;
  };
};

export type CampaignPlan = {
  reason: CampaignReason | null;
  season: CampaignSeason;
  owned: Array<CampaignItem>;
  full: boolean;
  spread: boolean;
  fee: number;
  days: Array<CampaignDay>;
  forecast: number;
  worstDraw: number;
  gridStar: boolean;
  carsStar: boolean;
  bill: Money;
  hardDay: CampaignHardDay;
};

export type CampaignError = { code: 'campaign-plan-invalid' };

export type RivalRequest = { seasons: Array<RivalPlan>; finale: RivalPlan; seed: number };

export type RivalAccepted = { id: string; links: { status: string; progress: string } };

export type RivalStatus = {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | 'failed';
  round: number;
  done: number;
  total: number;
  version: '1';
  answer: RivalAnswer | null;
  failure: string | null;
  plansStart: number;
  plansLeft: number;
  bestSafe: number;
  bestDays: number;
};

export type WorldDay = {
  start: string;
  timeZone: string;
  stepMinutes: number;
  substationRatio: Array<number>;
  estateA: WorldDayEstate;
  estateB: WorldDayEstate;
  block: Array<WorldDayBlock>;
  carsTotal: number;
  carsReady: number;
  blockReady: boolean;
  blockCost: Money;
  districtCost: Money;
};

export type WorldDayEstate = {
  transformerRatio: Array<number>;
  feederRatios: Array<Array<number>>;
  houses: Array<WorldDayHouse>;
  cars: Array<WorldDayCar>;
  estateCost: Money;
};

export type WorldDayHouse = {
  id: number;
  feeder: number;
  x: number;
  y: number;
  hasPv: boolean;
  baseW: Array<number>;
  pvW: Array<number>;
  batteryW: Array<number>;
  netW: Array<number>;
  cost: Money;
};

export type WorldDayCar = {
  houseId: number;
  arrival: string;
  departure: string;
  needWh: number;
  shortWh: number;
  ready: boolean;
  chargingW: Array<number>;
};

export type WorldDayBlock = {
  floorGroupsW: Array<number>;
  heatPumpW: number;
  pvW: number;
  chargingW: number;
  connectionRatio: number;
};

export type WorldDayError = { code: 'world-day-invalid' };

export type ProgressEvent = {
  kind: 'snapshot' | 'reset';
  eventId: number;
  runId: string;
  status: 'queued' | 'running' | 'completed' | 'cancelled' | 'failed';
  terminal: boolean;
  progress: {
    completedUnits: number;
    totalUnits: number;
    parameters: {
      round: number;
      plansStart: number;
      plansLeft: number;
      bestSafe: number;
      bestDays: number;
    };
  } | null;
  resetReason: string | null;
};

export type FinaleRules = {
  grant: number;
  prices: { TS: number; WA: number; WB: number };
  spreadFee: number;
  starLimits: Array<number>;
  days: number;
  secondCarPercent: number;
  squareKw: number;
  squareStartHour: number;
  squareEndHour: number;
  homesPerEstate: number;
};

export type FinaleCode =
  | '.'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L'
  | 'M'
  | 'N'
  | 'O'
  | 'P'
  | 'Q';

export type FinaleCause = { code: FinaleCode; count: number };

export type FinaleForecast = {
  season: CampaignSeason;
  sites: { A: number; B: number; BLOCK: number; SUBSTATION: number };
};

export type FinaleSummary = {
  owned: Array<'CA' | 'CB' | 'BA' | 'BB' | 'BS' | 'TA' | 'TB' | 'IA' | 'IB' | 'TS' | 'WA' | 'WB'>;
  full: boolean;
  spread: boolean;
  safe: number;
  stars: number;
  days: string;
  causes: Array<FinaleCause>;
  forecast: Array<FinaleForecast>;
};

export type FinaleDay = {
  reason: CampaignReason | null;
  season: CampaignSeason;
  start: string;
  safe: boolean;
  code: FinaleCode;
  day: CampaignDay;
};

export type RivalPlan = { items: Array<string>; night: 'half' | 'full'; timers: 'sync' | 'spread' };

export type RivalSettings = { equipment: number; allNight: boolean; spread: boolean };

export type RivalScore = { stars: number; safe: number };

export type RivalReason = {
  change: string;
  season: string;
  cause: string;
  days: number;
  stars: number;
  causeDays: number;
};

export type RivalAnswer = {
  game: { seasons: Array<RivalSettings>; finale: RivalSettings };
  score: RivalScore;
  best: RivalScore;
  playerWins: boolean;
  reason: RivalReason | null;
  stage: 'FINALE' | 'YEAR';
  player: RivalScore;
  playerDays: string;
  rivalDays: string;
  dominant: boolean;
  changes: Array<RivalChange>;
};

export type CampaignWeather = { version: '1'; temperatureC: Array<number>; sun: Array<number> };

export type RivalError = { code: 'campaign-rival-invalid'; season: string };

export type RivalChange = { item: string; enabled: boolean; when: string };

export type RivalAdvice = { version: '1'; best: number; change: FinaleChange | null };

export type FinaleChange = { gain: number; days: Array<number>; changes: Array<RivalChange> };

export interface SseEvent<T> {
  id: string;
  event: string;
  data: T;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(`Kilovista API returned HTTP ${status}`);
  }
}

async function requestJson<T>(transport: typeof fetch, url: string, init: RequestInit): Promise<T> {
  return (await (await requestResponse(transport, url, init)).json()) as T;
}

async function requestResponse(transport: typeof fetch, url: string, init: RequestInit) {
  const response = await transport(url, init);
  if (!response.ok) {
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    throw new ApiError(response.status, body);
  }
  return response;
}

async function* streamSse<T>(
  transport: typeof fetch,
  url: string,
  lastEventId?: string,
  signal?: AbortSignal,
): AsyncGenerator<SseEvent<T>> {
  const reader = await openSse(transport, url, lastEventId, signal);
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      buffer = buffer.replaceAll('\r\n', '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const frame = parseSseFrame<T>(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        if (frame) {
          yield frame;
        }
        boundary = buffer.indexOf('\n\n');
      }
      if (chunk.done) {
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function openSse(
  transport: typeof fetch,
  url: string,
  lastEventId?: string,
  signal?: AbortSignal,
) {
  const headers = lastEventId ? { 'Last-Event-ID': lastEventId } : undefined;
  const response = await transport(url, { headers, signal });
  if (!response.ok) {
    throw new ApiError(response.status, await response.text());
  }
  if (!response.body) {
    throw new Error('Progress response has no body');
  }
  return response.body.getReader();
}

function parseSseFrame<T>(frame: string): SseEvent<T> | null {
  const fields = frame.split('\n');
  const id = fields.find((line) => line.startsWith('id: '))?.slice(4);
  const event = fields.find((line) => line.startsWith('event: '))?.slice(7);
  const data = fields
    .filter((line) => line.startsWith('data: '))
    .map((line) => line.slice(6))
    .join('\n');
  return id && event && data ? { id, event, data: JSON.parse(data) as T } : null;
}

export function createKilovistaClient(baseUrl: string, transport: typeof fetch = fetch) {
  return {
    listCases() {
      return requestJson<Array<string>>(transport, new URL(`/api/v1/cases`, baseUrl).toString(), {
        method: 'GET',
      });
    },
    getCase(id: string) {
      return requestJson<CaseReplay>(
        transport,
        new URL(`/api/v1/cases/${encodeURIComponent(id)}`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    submitRival(input: RivalRequest, idempotencyKey: string) {
      return requestJson<RivalAccepted>(
        transport,
        new URL(`/api/v1/campaign/rivals`, baseUrl).toString(),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(input),
        },
      );
    },
    getRival(id: string) {
      return requestJson<RivalStatus>(
        transport,
        new URL(`/api/v1/campaign/rivals/${encodeURIComponent(id)}`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    cancelRival(id: string) {
      return requestJson<RivalStatus>(
        transport,
        new URL(`/api/v1/campaign/rivals/${encodeURIComponent(id)}`, baseUrl).toString(),
        { method: 'DELETE' },
      );
    },
    streamRivalProgress(id: string, lastEventId?: string, signal?: AbortSignal) {
      return streamSse<ProgressEvent>(
        transport,
        new URL(`/api/v1/campaign/rivals/${encodeURIComponent(id)}/progress`, baseUrl).toString(),
        lastEventId,
        signal,
      );
    },
    getCampaignTutorial() {
      return requestJson<CampaignTutorial>(
        transport,
        new URL(`/api/v1/campaign/tutorial`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    getCampaignRules() {
      return requestJson<CampaignRules>(
        transport,
        new URL(`/api/v1/campaign/rules`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    getCampaignPlan(plan: string) {
      return requestJson<CampaignPlan>(
        transport,
        new URL(`/api/v1/campaign/plans/${encodeURIComponent(plan)}`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    getWorldDay(selection: string) {
      return requestJson<WorldDay>(
        transport,
        new URL(`/api/v1/world/days/${encodeURIComponent(selection)}`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    getCampaignFinale(plan: string, seed: number) {
      return requestJson<FinaleSummary>(
        transport,
        new URL(
          `/api/v1/campaign/finales/${encodeURIComponent(plan)}` +
            `?seed=${encodeURIComponent(seed)}`,
          baseUrl,
        ).toString(),
        { method: 'GET' },
      );
    },
    getCampaignFinaleDay(plan: string, number: number, seed: number) {
      return requestJson<FinaleDay>(
        transport,
        new URL(
          `/api/v1/campaign/finales/${encodeURIComponent(plan)}/days/${number}` +
            `?seed=${encodeURIComponent(seed)}`,
          baseUrl,
        ).toString(),
        { method: 'GET' },
      );
    },
    getRivalAvailability() {
      return requestJson<{ available: boolean }>(
        transport,
        new URL(`/api/v1/campaign/rivals/availability`, baseUrl).toString(),
        { method: 'GET' },
      );
    },
    getCampaignWeather(seed: number) {
      return requestJson<CampaignWeather>(
        transport,
        new URL(
          `/api/v1/campaign/weather` + `?seed=${encodeURIComponent(seed)}`,
          baseUrl,
        ).toString(),
        { method: 'GET' },
      );
    },
    getRivalAdvice(input: RivalRequest) {
      return requestJson<RivalAdvice>(
        transport,
        new URL(`/api/v1/campaign/rivals/advice`, baseUrl).toString(),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        },
      );
    },
  };
}
