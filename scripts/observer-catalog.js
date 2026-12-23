/**
 * Copies Observer's id lists to a file: areas with their subareas, mini world changes, skills and
 * raid types (`packages/site-data/src/kept/raidTypes.ts`). They need a linked account, so this runs
 * in the browser: open the site with Observer linked, paste it in the DevTools console, and it
 * downloads `observer-catalog.json`. The session is read where the site keeps it and goes only to the
 * proxy, as in the site's own calls; the file holds nothing about the account.
 */
void (async () => {
  const LAST_RAID_TYPE = 2600
  const CHUNK = 200
  const { session, proxyUrl } = JSON.parse(localStorage.getItem('tibiagram:observer') ?? '{}')
  if (!session || session.expired) throw new Error('Link Tibia Observer on this site first.')
  const base = `${proxyUrl ?? 'https://proxy.tibiagram.workers.dev'}/api/v1.0`
  const call = async (path, body) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { accept: 'application/json', authorization: `Bearer ${session.bearerToken}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
    return res.json()
  }

  const catalog = {
    capturedAt: new Date().toISOString(),
    areaData: await call('/Area/GetAreaData'),
    miniWorldChanges: await call('/MiniWorldChanges/GetMiniWorldChanges'),
    skills: await call('/Skill'),
    raidTypes: [],
  }
  for (let from = 1; from <= LAST_RAID_TYPE; from += CHUNK) {
    const ids = Array.from({ length: Math.min(CHUNK, LAST_RAID_TYPE - from + 1) }, (_, i) => from + i)
    catalog.raidTypes.push(...(await call('/Raids/RaidTypeInformation', { ids })))
  }

  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(catalog, null, 2)], { type: 'application/json' }))
  a.download = 'observer-catalog.json'
  a.click()
  // Safari drops the download when its URL goes away right after the click.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  console.log(`${catalog.areaData.areas?.length} areas, ${catalog.areaData.subareas?.length} subareas, ${catalog.miniWorldChanges.length} mini world changes, ${catalog.raidTypes.length} raid types`)
})().catch((e) => console.error(e))
