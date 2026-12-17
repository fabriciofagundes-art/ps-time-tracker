const { test } = require("node:test");
const assert = require("node:assert/strict");
const { requestPrivacyChoice, cancelPrivacyChoice } = require("../plugin/privacy-dialog.js");
function fixture(t) {
  const ids = ["privacy-message","privacy-details","privacy-erase","privacy-reopen","privacy-cancel"];
  const nodes = Object.fromEntries(ids.map(id => [id, {
    style:{}, attrs:{}, textContent:"", listeners:new Map(),
    setAttribute(k,v){this.attrs[k]=v;},
    addEventListener(k,fn){this.listeners.set(k,fn);},
    removeEventListener(k,fn){if(this.listeners.get(k)===fn)this.listeners.delete(k);}
  }]));
  let resolve, options, closes=[];
  const dialog = {
    querySelector(selector){return nodes[selector.slice(1)];},
    uxpShowModal(opts){options=opts;return new Promise(r=>{resolve=r;});},
    close(choice){closes.push(choice);resolve(choice);}
  };
  const previous=globalThis.document;
  globalThis.document={getElementById:id=>id==="privacy-dialog"?dialog:null};
  t.after(()=>{cancelPrivacyChoice();if(previous===undefined)delete globalThis.document;else globalThis.document=previous;});
  return {nodes,dialog,closes,options:()=>options,emit(id,event,extra={}){
    nodes[id].listeners.get(event)?.({preventDefault(){},...extra});
  }};
}
test("post-close warning shows only reopen and cancel, accepts keyboard and removes listeners",async t=>{
  const f=fixture(t);
  const pending=requestPrivacyChoice({closed:true});
  assert.equal(f.nodes["privacy-reopen"].style.display,"flex");
  assert.equal(f.nodes["privacy-erase"].style.display,"none");
  assert.equal(f.nodes["privacy-erase"].attrs.tabindex,"-1");
  assert.equal(f.nodes["privacy-cancel"].style.display,"flex");
  assert.equal(f.options().size.width,360);
  assert.match(f.nodes["privacy-details"].textContent,/reabra o PSD/);
  assert.equal(await requestPrivacyChoice({closed:true}),"cancel");
  f.emit("privacy-reopen","keydown",{key:"Enter"});
  f.emit("privacy-reopen","click");
  assert.equal(await pending,"reopen");
  assert.deepEqual(f.closes,["reopen"]);
  for(const node of Object.values(f.nodes))assert.equal(node.listeners.size,0);
});
test("reopened document keeps explicit erase and cancellation choices",async t=>{
  const f=fixture(t);
  const pending=requestPrivacyChoice({name:"synthetic.psd"});
  assert.match(f.nodes["privacy-message"].textContent,/synthetic\.psd/);
  assert.equal(f.nodes["privacy-erase"].style.display,"flex");
  assert.equal(f.nodes["privacy-reopen"].attrs["aria-hidden"],"true");
  f.emit("privacy-erase","keyup",{key:" "});
  assert.equal(await pending,"erase");
  const clean=requestPrivacyChoice({name:"clean.psd",offerErase:false});
  assert.equal(f.nodes["privacy-erase"].style.display,"none");
  f.dialog.close("erase");
  assert.equal(await clean,"cancel");
});
test("native dismissal, cancellation and repeated openings are safe",async t=>{
  const f=fixture(t);
  for(const choice of ["reasonCanceled",undefined,"cancel"]){
    const pending=requestPrivacyChoice({closed:true});
    f.dialog.close(choice);
    assert.equal(await pending,"cancel");
  }
  const pending=requestPrivacyChoice({closed:true});
  cancelPrivacyChoice();
  assert.equal(await pending,"cancel");
  for(const node of Object.values(f.nodes))assert.equal(node.listeners.size,0);
});
