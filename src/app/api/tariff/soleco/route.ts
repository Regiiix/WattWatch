import { NextResponse } from "next/server";
import {
  formatServicePeriodLabel,
  getFallbackSolecoSnapshot,
  parseSolecoMainlandRates,
  parseSolecoMainlandResidential,
  type SolecoTariffSnapshot
} from "@/lib/solecoTariff";

export const revalidate = 43200; // 12 hours

const SOLECO_ENDPOINT = "https://www.soleco.com.ph/Controls/getpowerrates.cshtml";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6000;

const RESPONSE_HEADERS = {
  "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=86400"
};

let cachedSoleco: { snapshot: SolecoTariffSnapshot; expiresAt: number } | null = null;

export async function GET() {
  const now = Date.now();
  if (cachedSoleco && cachedSoleco.expiresAt > now) {
    return NextResponse.json(cachedSoleco.snapshot, {
      status: 200,
      headers: RESPONSE_HEADERS
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const upstream = await fetch(SOLECO_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: "grid=Mainland",
      signal: controller.signal,
      next: { revalidate }
    });

    if (!upstream.ok) {
      throw new Error(`SOLECO upstream responded with HTTP ${upstream.status}`);
    }

    const payload: unknown = await upstream.json();
    const parsed = parseSolecoMainlandResidential(payload);
    if (!parsed) {
      throw new Error("SOLECO payload did not include a valid Mainland Residential rate");
    }
    const parsedRates = parseSolecoMainlandRates(payload);

    const snapshot: SolecoTariffSnapshot = {
      rate: parsed.rate,
      servicePeriod: parsed.servicePeriod,
      periodLabel: formatServicePeriodLabel(parsed.servicePeriod),
      grid: "Mainland",
      consumerType: "RR",
      source: "live",
      fetchedAt: new Date(now).toISOString(),
      rates: parsedRates.length > 0 ? parsedRates : undefined
    };

    cachedSoleco = {
      snapshot,
      expiresAt: now + CACHE_TTL_MS
    };

    return NextResponse.json(snapshot, {
      status: 200,
      headers: RESPONSE_HEADERS
    });
  } catch {
    if (cachedSoleco) {
      return NextResponse.json(cachedSoleco.snapshot, {
        status: 200,
        headers: RESPONSE_HEADERS
      });
    }

    return NextResponse.json(getFallbackSolecoSnapshot(), {
      status: 200,
      headers: RESPONSE_HEADERS
    });
  } finally {
    clearTimeout(timeoutId);
  }
}
