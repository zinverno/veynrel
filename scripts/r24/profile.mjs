import {measure as previous} from "../r23/profile.mjs";
export {collection} from "../r23/profile.mjs";
export async function measure(ev,count) {
  await ev(`(()=>{
    const study=app.plugins.plugins["ai-knowledge-hub"].recallAuthoring.recall;
    const init=study.initialize;
    study.initialize=async function(...args) {
      const t=performance.now();
      const ret=await init.apply(this,args);
      window.r24Init=performance.now()-t;
      study.initialize=init;
      return ret;
    };
  })()`);
  const result=await previous(ev,count);
  result.initMs=await ev("window.r24Init");
  return result;
}
