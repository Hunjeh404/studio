// Run with node tests/aquarium.mjs (Node 22+). No database access.
import assert from 'node:assert/strict';
import {bestBySpecies} from '../public/angling.js';

const rows=[
 {owner:'D', fish:4, qty:11, best:45, recent:36},
 {owner:'M', fish:4, qty:2, best:97.4, recent:57.2},
 {owner:'kid',fish:0, qty:3, best:14.5, recent:8.2},
 {owner:'legacy',fish:0, qty:7, best:null},
 {owner:'legacy',fish:8, qty:1, best:null},
];
assert.equal(bestBySpecies([]).size,0);
for(const order of [rows,rows.toReversed()]){
 const tank=bestBySpecies(order);
 assert.equal(tank.size,3);
 assert.equal(tank.get(4),rows[1]);
 assert.equal(tank.get(0),rows[2]);
 assert.equal(tank.get(8),rows[4]);
}
const tie={owner:'kid',fish:4,best:97.4,qty:1};
assert.equal(bestBySpecies([tie,...rows]).get(4),bestBySpecies([...rows,tie]).get(4));
const newRecord={owner:'kid',fish:4,best:115,qty:2};
assert.equal(bestBySpecies([...rows,newRecord]).get(4),newRecord);
assert.equal(rows.reduce((s,r)=>s+r.qty,0),24);
console.log('Aquarium selection PASS');
