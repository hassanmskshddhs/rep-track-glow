import test from "node:test";
import assert from "node:assert/strict";
import {readDefaults, workoutKey} from "../src/workoutDefaults.ts";
test("defaults survive missing, malformed or invalid data",()=>{
  for(const raw of [null,"null","bad",'{"rest":-1,"step":0,"overview":"false"}'])
    assert.deepEqual(readDefaults(raw),{rest:90,step:2.5,overview:false});
});
test("valid choices persist independently for each profile",()=>{
  assert.notEqual(workoutKey("a"),workoutKey("b"));
  assert.deepEqual(readDefaults('{"rest":120,"step":1.25,"overview":true}'),{rest:120,step:1.25,overview:true});
});
