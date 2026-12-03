import test from "node:test";
import assert from "node:assert/strict";
import {inspectBounds,inspectLog,audit} from "../scripts/pdf-quality.mjs";
const page=(x)=>'<page width="432" height="648"><word xMin="20" yMin="20" xMax="'+x+'" yMax="40">Text</word></page>';
test("valid geometry",()=>assert.equal(inspectBounds(page(100)).violations.length,0));
test("overflow",()=>assert.equal(inspectBounds(page(433)).violations[0].page,1));
test("missing geometry",()=>assert.throws(()=>inspectBounds("")));
test("overfull",()=>assert.equal(inspectLog("Overfull \\hbox (201.6pt too wide)").overfull,1));
test("missing glyph",()=>assert.equal(inspectLog("Missing character: x").unresolved,true));
test("missing artifacts fail closed",()=>assert.equal(audit("/nonexistent-booksmith-test").status,"FAIL"));

test("sparse interior pages are editorial findings rather than clipping",()=>{
  const word='<word xMin="55" yMin="80" xMax="80" yMax="90">Body</word>';
  const folio='<word xMin="210" yMin="610" xMax="225" yMax="620">12</word>';
  const wrap=body=>'<page width="432" height="648">'+body+'</page>';
  const r=inspectBounds(wrap(word)+wrap(word+folio)+wrap(word.repeat(35)+folio));
  assert.equal(r.violations.length,0);
  assert.deepEqual(r.sparsePages,[{page:2,bodyWords:1,bodyHeight:10}]);
});
