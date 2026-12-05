import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const root=new URL('../',import.meta.url),pkg=JSON.parse(await readFile(new URL('packages/core/package.json',root),'utf8'));
const out=new URL(`../wika_discovery/public/sdk/${pkg.version}/`,root);
const compiled=await build({entryPoints:[new URL('packages/core/src/widgets.ts',root).pathname],bundle:true,minify:true,format:'esm',target:'es2022',write:false});
const js=compiled.outputFiles[0].contents;
const css=Buffer.from(`.wika-widget-status{display:inline-flex;align-items:center;gap:.35rem;margin-inline:.5rem;font:inherit;font-size:.85em}.wika-widget-status[data-state=pending]::before,.wika-widget-status[data-state=included]::before{content:'';width:.5rem;height:.5rem;border-radius:50%;background:#dd8100}.wika-widget-status[data-state=finalized]::before{content:'✓';color:#16834b}.wika-widget-status[data-state=failed],.wika-widget-status[data-state=error]{color:#b3261e}@media(prefers-reduced-motion:reduce){.wika-widget-status{animation:none}}`);
const files={'wika.js':js,'wika.css':css},artifacts={};
for(const [name,bytes] of Object.entries(files))artifacts[name]={bytes:bytes.length,gzipBytes:gzipSync(bytes).length,integrity:'sha384-'+createHash('sha384').update(bytes).digest('base64')};
if(artifacts['wika.js'].gzipBytes>80*1024)throw Error('Vanilla toolkit exceeds the 80KB gzip budget.');
const facadeBuild=await build({entryPoints:[new URL('packages/core/src/browser.ts',root).pathname],bundle:true,minify:true,format:'esm',target:'es2022',write:false}),facade=facadeBuild.outputFiles[0].contents;
if(gzipSync(facade).length>50*1024)throw Error('Browser facade exceeds 50KB gzip.');
// Check BEFORE writing. A frozen release may never silently change at its existing URL.
let frozen;
try{frozen=JSON.parse(await readFile(new URL(`compatibility/website-v1/${pkg.version}/manifest.json`,root),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(frozen)for(const name of Object.keys(files))if(frozen.artifacts[name]?.integrity!==artifacts[name].integrity)throw Error(`Released ${pkg.version}/${name} changed. Increment the SDK version and preserve the archived assets.`);
await mkdir(out,{recursive:true});for(const [name,bytes] of Object.entries(files))await writeFile(new URL(name,out),bytes);
await writeFile(new URL('manifest.json',out),JSON.stringify({version:pkg.version,apiMajor:1,artifacts},null,2)+'\n');console.log(JSON.stringify({version:pkg.version,facadeGzip:gzipSync(facade).length,artifacts},null,2));
