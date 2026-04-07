/**
 * Outbound fetch to CelesTrak with conservative behavior for Workers and rate limits.
 *
 * - Sets a clear User-Agent (some CDNs throttle anonymous clients).
 * - On Cloudflare Workers, sets `cf` cache on subrequests so many isolates share one CelesTrak hit.
 * @see https://developers.cloudflare.com/workers/runtime-apis/request/#the-cf-property-requestinit
 */

const USER_AGENT = 'ArvakerMissionViz/1.0 (+https://arvaker.rosse.land; telemetry TLE cache)';

type CfFetchInit = RequestInit & {
  cf?: { cacheTtl?: number; cacheEverything?: boolean; cacheTtlByStatus?: Record<string, number> };
};

function buildInit(): CfFetchInit {
  const init: CfFetchInit = {
    headers: {
      Accept: 'text/plain,text/tab-separated-values,*/*;q=0.8',
      'User-Agent': USER_AGENT,
    },
  };

  // Honored in Cloudflare Workers; ignored in local Node `next dev` (extra keys dropped).
  init.cf = {
    cacheEverything: true,
    cacheTtl: 21_600,
    cacheTtlByStatus: { '200-299': 21_600, '404': 300, '500-599': 60 },
  };

  return init;
}

/** GET CelesTrak and return response body as text; throws if not ok. */
export async function celestrakFetchText(url: string): Promise<string> {
  const res = await fetch(url, buildInit());
  if (!res.ok) {
    throw new Error(`CelesTrak ${res.status} ${res.statusText}`);
  }
  return res.text();
}
