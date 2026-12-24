import {rm,mkdir,cp} from 'node:fs/promises';
const root=new URL('../',import.meta.url), dst=new URL('www/',root);
await rm(dst,{recursive:true,force:true});await mkdir(dst,{recursive:true});
for(const f of ['index.html','styles.css','app.js','api.js','config.js','domain.js','store.js','export.js','stats.js','charts.js','updates.js','manifest.webmanifest','icons','assets'])await cp(new URL(f,root),new URL(f,dst),{recursive:true});
