import "server-only";
import { ApiError } from "./auth";

// Typical dimensions/weight for a fully loaded 26ft box truck — the
// project's biggest size — used as a fixed worst case for every request,
// regardless of which size the customer ends up picking. Approximate;
// adjust if the real fleet differs.
const RESTRICTIONS = { height: 3.6, width: 2.5, length: 9, weight: 7 };

// api.openrouteservice.org was retired 2026-11-24 in favour of a unified
// HeiGIT API gateway — same auth (a raw key in the `Authorization` header,
// no "Bearer" prefix) and request/response shape, just this new base path
// (confirmed directly against the live endpoint, not just HeiGIT's own
// announcement, since their docs don't spell out the full URL).
const ORS_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson";

export type RouteResult = { coordinates: [number, number][]; distanceKm: number } | null;

async function fetchOrsRoute(
  apiKey: string,
  pickup: [number, number],
  dropoff: [number, number],
  withRestrictions: boolean,
): Promise<RouteResult> {
  const body: Record<string, unknown> = { coordinates: [pickup, dropoff] };
  if (withRestrictions) {
    body.options = { vehicle_type: "hgv", profile_params: { restrictions: RESTRICTIONS } };
  }

  const response = await fetch(ORS_DIRECTIONS_URL, {
    method: "POST",
    headers: { Authorization: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) return null;

  const data = await response.json();
  const feature = data?.features?.[0];
  const coordinates = feature?.geometry?.coordinates;
  const distanceMeters = feature?.properties?.summary?.distance;
  if (!Array.isArray(coordinates) || typeof distanceMeters !== "number") return null;
  return { coordinates, distanceKm: distanceMeters / 1000 };
}

/**
 * Replaces the `calculate-route` Supabase Edge Function — truck-aware route
 * distance via OpenRouteService's `driving-hgv` profile (Mapbox, still used
 * for the map itself, has no truck-restriction routing). Always routes for
 * the fleet's biggest truck (26ft, fully loaded) rather than per the
 * customer's chosen size, so one route/distance is valid no matter which
 * size they end up picking.
 */
export async function calculateTruckRoute(
  pickup: [number, number],
  dropoff: [number, number],
): Promise<RouteResult> {
  const apiKey = process.env.ORS_API_KEY;
  if (!apiKey) throw new ApiError(500, "Routing is not configured yet.");

  // Restricted first (a real truck-safe route where OSM has the data); if no
  // such route exists, fall back to a plain route rather than returning
  // nothing — the caller (MoveMap.tsx) already falls back to straight-line
  // distance if this whole call comes back empty, so a plain route here is
  // still strictly better than that.
  const restricted = await fetchOrsRoute(apiKey, pickup, dropoff, true);
  return restricted ?? (await fetchOrsRoute(apiKey, pickup, dropoff, false));
}
