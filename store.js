// IndexedDB: spazio separato per ogni account Supabase.
let dbPromise;
function db(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open('garcon-local-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('kv');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  return dbPromise;
}
export async function get(key){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const req=database.transaction('kv','readonly').objectStore('kv').get(key);
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
export async function put(key,value){
  const database=await db();return new Promise((resolve,reject)=>{
    const tx=database.transaction('kv','readwrite');tx.objectStore('kv').put(value,key);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Salvataggio annullato'));
  });
}
export async function del(key){
  const database=await db();return new Promise((resolve,reject)=>{
    const tx=database.transaction('kv','readwrite');tx.objectStore('kv').delete(key);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Operazione annullata'));
  });
}
