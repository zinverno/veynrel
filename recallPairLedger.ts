import type { PairKind } from "./recall/pairs";

export interface PairAttempt {
  id:string;
  digest:string;
  consentAt:number;
  model:string;
  provider:"baidu";
  kopecks:number;
  pending?:"one";
  generation?:string;
  endedAt?:number;
  status:"intent"|"unknown"|"cancelled"|"settled";
  cost?:number;
  result?:PairKind|"rejected"|"unavailable";
}

// Separate from the study log. Unique indexes serialize tabs and disallow reusing a receipt.
// A crash anywhere after the committed intent leaves the sole pending slot occupied.
function transaction<T>(action:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T> {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("veynrel-recall-pair-billing",1);
    let blocked=false;
    open.onerror=open.onblocked=()=>{blocked=true;reject(Error());};
    open.onupgradeneeded=()=>{
      const store=open.result.createObjectStore("attempts",{keyPath:"id"});
      for (const key of ["pending","generation"]) store.createIndex(key,key,{unique:true});
    };
    open.onsuccess=()=>{
      const db=open.result;
      if(blocked){db.close();return;}
      try {
        const tx=db.transaction("attempts","readwrite",{durability:"strict"});
        tx.onabort=()=>reject(Error());
        const request=action(tx.objectStore("attempts"));
        tx.oncomplete=()=>resolve(request.result);
      } catch {reject(Error());}
      finally {db.close();}
    };
  });
}

export const pairLedger={
  async reserve(row:PairAttempt) {await transaction(store=>store.add(row));},
  async finish(row:PairAttempt) {await transaction(store=>store.put(row));},
  pending():Promise<PairAttempt|undefined> {return transaction(store=>store.index("pending").get("one"));},
};
