// node scripts/fetch-refs.mjs : downloads reference images (looked at, never shipped) into review/tmp/refs, with a list of licenses.
import { mkdirSync, writeFileSync } from 'node:fs';
const out = 'review/tmp/refs', list = [], UA = { headers: { 'User-Agent': 'universe-prompt/1.0 (wawasensei)' } };
const save = async (dir, name, url, note) => {
  mkdirSync(`${out}/${dir}`, { recursive: true });
  const r = await fetch(url, UA).catch(e => ({ ok: false, status: e.message }));
  const type = r.ok ? r.headers.get('content-type') : '';
  if (r.ok && type.includes('image')) { writeFileSync(`${out}/${dir}/${name}.jpg`, Buffer.from(await r.arrayBuffer())); list.push(`${dir}/${name}.jpg | ${note} | ${url}`); }
  console.log(dir, name, r.status, type, note.slice(0, 170));
};
for (const [site, id] of [['hubble', 'heic0601a'], ['hubble', 'heic0506a'], ['hubble', 'heic0503a'], ['hubble', 'heic1520a'], ['hubble', 'heic1509a'], ['webb', 'weic2205a'], ['webb', 'weic2216b'], ['webb', 'weic2212a']]) {
  const page = await (await fetch(`https://esa${site}.org/images/${id}/`, UA)).text();
  const title = /<title>([^<|]*)/.exec(page)?.[1].trim(), credit = /class="credit"[^>]*>([\s\S]{0,400}?)<\/div>/.exec(page)?.[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  await save('space', id, `https://cdn.esa${site}.org/archives/images/screen/${id}.jpg`, `${title} | ${credit} | CC BY 4.0`);
}
for (const q of ['manhattan night aerial', 'new york city night helicopter', 'midtown manhattan night empire state building view']) {
  const u = new URL('https://api.openverse.org/v1/images/');
  u.search = new URLSearchParams({ q, page_size: 10, license: 'by,by-sa,cc0,pdm' });
  const r = await fetch(u, UA);
  if (!r.ok) { console.log(q, r.status); continue; }
  let i = 0;
  for (const x of (await r.json()).results) if (x.width >= 1000 && x.width > x.height && i < 6) await save('city', `${q.replaceAll(' ', '-').slice(0, 16)}-${++i}`, x.url, `${x.title} | ${x.creator} | ${x.license} ${x.license_version} | ${x.foreign_landing_url}`);
}
writeFileSync(`${out}/LICENSES.txt`, list.join('\n'));
