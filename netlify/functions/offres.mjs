
// Clés à mettre dans Netlify > Environment variables : LBA_TOKEN, FT_CLIENT_ID, FT_CLIENT_SECRET
const json = async (u, o) => { const r = await fetch(u, { ...o, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.status === 204 ? {} : r.json(); };
 
async function lba(rome, lat, lng) {
  const d = await json(`https://api.apprentissage.beta.gouv.fr/api/job/v1/search?romes=${rome}&latitude=${lat}&longitude=${lng}&radius=30`,
    { headers: { Authorization: 'Bearer ' + process.env.LBA_TOKEN } });
  const map = (j, i, spont) => { const w = j.workplace || {}, c = w.location?.geopoint?.coordinates; if (!c) return null;
    return { id: (spont ? 'lbr' : 'lbj') + i, name: w.brand || w.name || w.legal_name || 'Entreprise',
      role: spont ? 'Candidature spontanée' : j.offer?.title || 'Offre en alternance', type: spont ? 'spont' : 'alt',
      lng: c[0], lat: c[1], addr: w.location.address || '', salary: 'Voir offre', duration: 'À définir',
      url: j.apply?.url || null, src: 'La Bonne Alternance' }; };
  return [...(d.jobs || []).map((j, i) => map(j, i, false)), ...(d.recruiters || []).map((j, i) => map(j, i, true))];
}
 
async function franceTravail(rome, lat, lng) {
  const t = await json('https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.FT_CLIENT_ID,
      client_secret: process.env.FT_CLIENT_SECRET, scope: 'api_offresdemploiv2 o2dsoffre' }) });
  const [c] = await json(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lng}&fields=code`);
  if (!c) return [];
  const d = await json(`https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search?codeROME=${rome}&commune=${c.code}&distance=30&natureContrat=E2,FS&range=0-149`,
    { headers: { Authorization: 'Bearer ' + t.access_token } });
  return (d.resultats || []).map(o => { const l = o.lieuTravail || {}; if (l.latitude == null) return null;
    return { id: 'ft' + o.id, name: o.entreprise?.nom || 'Entreprise', role: o.intitule, type: 'alt', lat: l.latitude, lng: l.longitude,
      addr: l.libelle || '', salary: o.salaire?.libelle || 'Voir offre', duration: o.typeContratLibelle || 'À définir',
      url: o.origineOffre?.urlOrigine || null, src: 'France Travail' }; });
}
 
export default async (req) => {
  const p = new URL(req.url).searchParams, rome = p.get('rome'), lat = Number(p.get('lat')), lng = Number(p.get('lng'));
  if (!/^[A-N]\d{4}$/.test(rome || '') || !p.get('lat') || !p.get('lng') || !isFinite(lat) || !isFinite(lng))
    return new Response('Paramètres invalides', { status: 400 });
  const res = await Promise.allSettled([lba(rome, lat, lng), franceTravail(rome, lat, lng)]);
  res.forEach(r => r.status === 'rejected' && console.error(r.reason.message));
  const offres = res.flatMap(r => r.value || []).filter(Boolean);
  return Response.json(offres, { headers: { 'Cache-Control': res.every(r => r.status === 'fulfilled') ? 'public, max-age=900' : 'no-store' } });
};
 
