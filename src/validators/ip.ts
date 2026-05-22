import { open, type Reader, type CityResponse } from "maxmind";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import type { IpResponse } from "../schemas/ip";
import { config } from "../config";

// Resolve the DB path via the central, Zod-validated config. Override via
// GEOLITE2_PATH if needed (tests, containerised builds, alternate install
// layouts).
const DB_PATH = config.geoLite2Path;

// Singleton promise — lazy. We expose it via a function so importing this
// module never triggers an open (which would crash module load if the DB
// file is missing or corrupt). The server calls geoIpReady() at startup to
// fail fast; tests that don't need geo data can skip it.
let _geoIpReady: Promise<Reader<CityResponse>> | null = null;

export function geoIpReady(): Promise<Reader<CityResponse>> {
  if (!_geoIpReady) _geoIpReady = openAndVerify();
  return _geoIpReady;
}

async function openAndVerify(): Promise<Reader<CityResponse>> {
  const reader = await open<CityResponse>(DB_PATH);
  // Sentinel: 8.8.8.8 must resolve to US. Catches a corrupt or stale DB
  // before any traffic hits the validator.
  const sentinel = reader.get("8.8.8.8");
  if (sentinel?.country?.iso_code !== "US") {
    throw new Error(
      `GeoLite2 sentinel check failed at ${DB_PATH}: expected US for 8.8.8.8, got ${
        sentinel?.country?.iso_code ?? "null"
      }`,
    );
  }
  return reader;
}

// Treat anything that's not a globally-routable unicast address as "private"
// for the purposes of our validator. ipaddr.js handles IPv4, IPv6, IPv4-mapped
// IPv6 (auto-unwrap), CGNAT (100.64/10), AWS IMDS (169.254/16), multicast,
// reserved, loopback, link-local, and unique-local in one place.
function isPrivateIp(ip: string): boolean {
  try {
    // ipaddr.process auto-unwraps IPv4-mapped IPv6 (::ffff:a.b.c.d) and
    // dispatches to IPv4 or IPv6 .range(). "unicast" means globally-routable;
    // anything else (private, loopback, linkLocal, uniqueLocal, multicast,
    // reserved, carrierGradeNat, etc.) we treat as private/non-public.
    const range = ipaddr.process(ip).range();
    return range !== "unicast";
  } catch {
    return false;
  }
}

export async function validateIp(input: string): Promise<IpResponse> {
  const start = performance.now();
  const fail: IpResponse = {
    ip: input,
    valid: false,
    is_private: false,
    country_code: null,
    city: null,
    latitude: null,
    longitude: null,
    processing_time_ms: 0,
  };
  if (!input || isIP(input) === 0) {
    return { ...fail, processing_time_ms: Math.round(performance.now() - start) };
  }
  const isPrivate = isPrivateIp(input);
  if (isPrivate) {
    return {
      ip: input,
      valid: true,
      is_private: true,
      country_code: null,
      city: null,
      latitude: null,
      longitude: null,
      processing_time_ms: Math.round(performance.now() - start),
    };
  }
  // If geoIpReady() rejects (missing/corrupt DB), the error propagates to the
  // route handler. server.ts is expected to await geoIpReady() at startup so
  // this should never happen at request time.
  const r = await geoIpReady();
  const lookup = r.get(input);
  return {
    ip: input,
    valid: true,
    is_private: false,
    country_code: lookup?.country?.iso_code ?? null,
    city: lookup?.city?.names?.en ?? null,
    latitude: lookup?.location?.latitude ?? null,
    longitude: lookup?.location?.longitude ?? null,
    processing_time_ms: Math.round(performance.now() - start),
  };
}
