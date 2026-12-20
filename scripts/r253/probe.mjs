export async function run({ev,result,plugins}){
  await ev('window.nativeTool=app.plugins.plugins['+JSON.stringify(plugins[0])+'];void 0');
  result.surface=await ev(`(()=>{const p=nativeTool;
    const methods=x=>[...new Set([...Object.keys(x),...Object.getOwnPropertyNames(Object.getPrototypeOf(x)??{})])].filter(n=>typeof x[n]==='function');
    const parts=Object.fromEntries(Object.keys(p).filter(k=>/service|manager|store|generator|provider|index|scheduler|command|ai|adapter|data|model/i.test(k)&&p[k]&&typeof p[k]==='object').map(k=>[k,methods(p[k])]));
    return {methods:methods(p),settings:Object.keys(p.settings??{}),parts}
  })()`);
}
