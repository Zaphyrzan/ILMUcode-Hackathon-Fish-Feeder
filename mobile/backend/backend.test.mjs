import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openBackend } from './service.mjs';
import { createSimulator } from './simulator.mjs';

function sqlite() {
  const db = new DatabaseSync(':memory:');
  const driver = {
    execAsync: sql => db.exec(sql),
    runAsync: (sql,...args) => db.prepare(sql).run(...args),
    getFirstAsync: (sql,...args) => db.prepare(sql).get(...args),
    getAllAsync: (sql,...args) => db.prepare(sql).all(...args),
    async withExclusiveTransactionAsync(work) {
      db.exec('BEGIN IMMEDIATE');
      try { await work(driver); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    }
  };
  return driver;
}

const hub='demo-hub', node='demo-node';
const cmd={hub,node,id:'operator-action-1',unit:'g',amount:20};

test('two phones, lost reply, restart and duplicate delivery', async () => {
  const sim=createSimulator(), db=sqlite();
  let api=await openBackend(db,sim);
  await api.sync(hub);
  sim.dropNextReply();
  assert.equal((await api.feed(cmd)).state,'unknown');
  await assert.rejects(api.feed({...cmd,id:'retry'}));
  sim.disconnect();
  api=await openBackend(db,sim);
  assert.equal((await api.history(hub,node))[0].state,'unknown');
  sim.reconnect();
  await api.sync(hub);
  await api.sync(hub);
  assert.equal((await api.feed(cmd)).state,'completed');
  assert.equal(sim.dispenses,1);
  assert.equal((await api.recentEvents(hub,node)).length,1);
  const other=await openBackend(sqlite(),sim);
  await other.sync(hub);
  assert.equal((await other.recentEvents(hub,node))[0].state,'completed');
});

test('concurrent retry, conflicting payload, authorization and schedule readback',async () => {
  const sim=createSimulator(), api=await openBackend(sqlite(),sim);
  await api.sync(hub);
  await Promise.all([api.feed(cmd),api.feed(cmd)]);
  assert.equal(sim.dispenses,1);
  await assert.rejects(api.feed({...cmd,amount:5}));
  await assert.rejects(api.feed({...cmd,id:'big',amount:101}));
  const rule={...cmd,id:'morning',days:127,minute:480,enabled:true};
  await api.saveSchedule(rule);
  assert.equal((await api.listSchedules(hub,node))[0].state,'confirmed');
  sim.disconnect();
  await assert.rejects(api.feed({...cmd,id:'offline'}));
  assert.equal((await api.listFeeders(hub))[0].name,'Demo feeder');
});

test('invalid event rolls back inventory, cursor and batch',async () => {
  const db=sqlite();
  const api=await openBackend(db,{session:()=>({hub,authorized:true,snapshot:()=>({
    nodes:[{id:node,name:'x',pond:'p',unit:'g',maximum:1,reachable:true}],
    events:[{id:'bad',state:'invented'}],cursor:'5'})})});
  await assert.rejects(api.sync(hub));
  assert.equal((await api.listFeeders(hub)).length,0);
  assert.equal(await db.getFirstAsync('SELECT * FROM cursors'),undefined);
});

test('timestamps preserve newest sensor value, labels survive sync, schedule mismatch stays unconfirmed',async () => {
  const sim=createSimulator(), s=sim.session();
  let observed=200;
  const adapter={session:()=>({...s,async snapshot(cursor,signal) {
    const page=await s.snapshot(cursor,signal);
    page.nodes[0].readings=[{metric:'battery',unit:'V',value:3.2,observed}];
    return page;
  },readSchedule:async()=>null})};
  const api=await openBackend(sqlite(),adapter);
  await api.sync(hub);
  await api.labelFeeder(hub,node,'West feeder','Pond B');
  observed=100;
  await api.sync(hub);
  assert.equal((await api.readings(hub,node))[0].observed,200);
  assert.equal((await api.listFeeders(hub))[0].pond,'Pond B');
  await assert.rejects(api.saveSchedule({...cmd,days:1,minute:10,enabled:true}));
  assert.equal((await api.listSchedules(hub,node))[0].state,'unconfirmed');
});

test('startup recovers a previously interrupted reservation', async () => {
  const db=sqlite(), sim=createSimulator();
  await openBackend(db,sim);
  db.runAsync("INSERT INTO commands VALUES(?,?,?,?,?,?,?,0)",cmd.id,hub,node,20,'g',1,'requested');
  const api=await openBackend(db,sim);
  await api.sync(hub);
  await assert.rejects(api.feed({...cmd,id:'second'}));
  await api.review(cmd.id);
  assert.equal((await api.feed({...cmd,id:'second'})).state,'completed');
  assert.equal(sim.dispenses,1);
});

test('reviewing an unresolved result is a one-shot release', async () => {
  // The guard "No unresolved result to review" means each unresolved result
  // can be reviewed exactly once; a repeat call must be rejected so callers
  // cannot re-confirm the same hardware activity.
  const sim=createSimulator(), api=await openBackend(sqlite(),sim);
  await api.sync(hub);
  sim.dropNextReply();
  assert.equal((await api.feed(cmd)).state,'unknown');
  await api.review(cmd.id);
  await assert.rejects(api.review(cmd.id),/No unresolved result/);
  assert.equal((await api.feed({...cmd,id:'next'})).state,'completed');
  // The dropped-reply feed still dispensed once; 'next' dispensed once more.
  assert.equal(sim.dispenses,2);
});
