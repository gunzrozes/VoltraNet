import { ClientRecord, GisClientMarker, OdpNode } from '../types/billing';

export interface UncoveredGisClientInfo {
  marker: GisClientMarker;
  reason: 'no_odp' | 'port_full' | 'out_of_range';
  nearestOdpDistMeters: number | null;
}

export interface OdpPlacementSuggestion {
  id: string;
  suggestedName: string;
  lat: number;
  lng: number;
  uncoveredCount: number;
  uncoveredClientIds: string[];
  uncoveredClientNames: string[];
  avgDropDistanceMeters: number;
  maxDropDistanceMeters: number;
  recommendedPorts: 8 | 16 | 24;
  nearestExistingOdp?: {
    id: string;
    name: string;
    distanceMeters: number;
  };
  densityScore: number;
}

export interface NetworkCoverageScanResult {
  scannedAt: string;
  maxRadiusMeters: number;
  totalGisClients: number;
  coveredCount: number;
  uncoveredClients: UncoveredGisClientInfo[];
  unmappedBillingClients: ClientRecord[];
  suggestions: OdpPlacementSuggestion[];
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function scanNetworkAndSuggestOdps(
  odps: OdpNode[],
  gisClients: GisClientMarker[],
  billingClients: ClientRecord[],
  maxRadiusMeters = 150
): NetworkCoverageScanResult {
  // Compute used ports per ODP
  const portUsage = new Map<string, number>();
  gisClients.forEach((c) => {
    if (c.odpId) {
      portUsage.set(c.odpId, (portUsage.get(c.odpId) || 0) + 1);
    }
  });

  const uncoveredClients: UncoveredGisClientInfo[] = [];
  let coveredCount = 0;

  for (const gc of gisClients) {
    let nearestDist: number | null = null;
    odps.forEach((o) => {
      const d = haversineDistanceMeters(gc.lat, gc.lng, o.lat, o.lng);
      if (nearestDist === null || d < nearestDist) nearestDist = d;
    });

    const linkedOdp = odps.find((o) => o.id === gc.odpId);
    if (!linkedOdp) {
      uncoveredClients.push({
        marker: gc,
        reason: 'no_odp',
        nearestOdpDistMeters: nearestDist,
      });
      continue;
    }

    const used = portUsage.get(linkedOdp.id) ?? linkedOdp.usedPort ?? 0;
    const distToLinked = haversineDistanceMeters(
      gc.lat,
      gc.lng,
      linkedOdp.lat,
      linkedOdp.lng
    );

    if (used > linkedOdp.totalPort) {
      uncoveredClients.push({
        marker: gc,
        reason: 'port_full',
        nearestOdpDistMeters: distToLinked,
      });
    } else if (distToLinked > maxRadiusMeters) {
      uncoveredClients.push({
        marker: gc,
        reason: 'out_of_range',
        nearestOdpDistMeters: distToLinked,
      });
    } else {
      coveredCount++;
    }
  }

  // Check billing clients not mapped on GIS
  const gisNames = new Set(gisClients.map((g) => g.name.toLowerCase()));
  const gisIps = new Set(gisClients.map((g) => g.ip.toLowerCase()));
  const unmappedBillingClients = billingClients.filter(
    (c) => !gisNames.has(c.name.toLowerCase()) && !gisIps.has(c.ip.toLowerCase())
  );

  // Greedy density-first spatial clustering of uncovered GIS clients
  const remaining = new Set(uncoveredClients.map((u) => u.marker.id));
  const suggestions: OdpPlacementSuggestion[] = [];
  let clusterIndex = 1;

  while (remaining.size > 0) {
    // Pick seed with most uncovered neighbors within maxRadiusMeters
    let bestSeed: GisClientMarker | null = null;
    let bestNeighbors: GisClientMarker[] = [];

    for (const u of uncoveredClients) {
      if (!remaining.has(u.marker.id)) continue;
      const neighbors = uncoveredClients
        .filter((other) => remaining.has(other.marker.id))
        .map((other) => other.marker)
        .filter(
          (m) =>
            haversineDistanceMeters(u.marker.lat, u.marker.lng, m.lat, m.lng) <=
            maxRadiusMeters * 1.35
        );
      if (neighbors.length > bestNeighbors.length) {
        bestSeed = u.marker;
        bestNeighbors = neighbors;
      }
    }

    if (!bestSeed || bestNeighbors.length === 0) break;

    // Centroid calculation
    const latSum = bestNeighbors.reduce((s, m) => s + m.lat, 0);
    const lngSum = bestNeighbors.reduce((s, m) => s + m.lng, 0);
    const centerLat = Number((latSum / bestNeighbors.length).toFixed(7));
    const centerLng = Number((lngSum / bestNeighbors.length).toFixed(7));

    // Re-collect uncovered nodes within maxRadiusMeters of centroid
    const clusterMembers = uncoveredClients
      .filter((u) => remaining.has(u.marker.id))
      .map((u) => u.marker)
      .filter(
        (m) => haversineDistanceMeters(centerLat, centerLng, m.lat, m.lng) <= maxRadiusMeters
      );

    const finalMembers = clusterMembers.length > 0 ? clusterMembers : bestNeighbors;
    finalMembers.forEach((m) => remaining.delete(m.id));

    const distances = finalMembers.map((m) =>
      haversineDistanceMeters(centerLat, centerLng, m.lat, m.lng)
    );
    const avgDist = Math.round(
      distances.reduce((a, b) => a + b, 0) / Math.max(1, distances.length)
    );
    const maxDist = Math.max(0, ...distances);

    let nearestOdp: OdpPlacementSuggestion['nearestExistingOdp'];
    for (const o of odps) {
      const dist = haversineDistanceMeters(centerLat, centerLng, o.lat, o.lng);
      if (!nearestOdp || dist < nearestOdp.distanceMeters) {
        nearestOdp = { id: o.id, name: o.name, distanceMeters: dist };
      }
    }

    const recommendedPorts: 8 | 16 | 24 =
      finalMembers.length > 10 ? 24 : finalMembers.length > 5 ? 16 : 8;

    const areaHectares = Math.max(
      0.5,
      (Math.PI * maxRadiusMeters * maxRadiusMeters) / 10000
    );
    const densityScore = Math.round((finalMembers.length / areaHectares) * 10) / 10;

    suggestions.push({
      id: `SUG-ODP-${clusterIndex}`,
      suggestedName: `ODP-AUTO-${String(odps.length + clusterIndex).padStart(2, '0')}`,
      lat: centerLat,
      lng: centerLng,
      uncoveredCount: finalMembers.length,
      uncoveredClientIds: finalMembers.map((m) => m.id),
      uncoveredClientNames: finalMembers.map((m) => m.name),
      avgDropDistanceMeters: avgDist,
      maxDropDistanceMeters: maxDist,
      recommendedPorts,
      nearestExistingOdp: nearestOdp,
      densityScore,
    });
    clusterIndex++;
  }

  suggestions.sort((a, b) => b.uncoveredCount - a.uncoveredCount);

  return {
    scannedAt: new Date().toLocaleTimeString('id-ID'),
    maxRadiusMeters,
    totalGisClients: gisClients.length,
    coveredCount,
    uncoveredClients,
    unmappedBillingClients,
    suggestions,
  };
}
