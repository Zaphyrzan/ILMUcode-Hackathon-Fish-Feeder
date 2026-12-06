import { initialize } from './schema.mjs';

function check(condition, message) {
  if (!condition) throw new Error(message);
}
function token(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}
function quantity(amount, unit, feeder) {
  check(feeder && feeder.reachable && Number.isSafeInteger(amount) && amount > 0 &&
    amount <= feeder.maximum && unit === feeder.unit, 'Unavailable feeder or unsupported portion');
}
async function bounded(operation) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([operation(controller.signal), new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Hub timeout')); }, 6000);
    })]);
  } finally { clearTimeout(timer); }
}

export async function openBackend(db, adapter, now = Date.now) {
  await initialize(db);
  // The adapter binds every operation to this authenticated session, including after reconnect.
  const session = hub => {
    const s = adapter.session();
    check(s?.authorized === true && token(hub) && s.hub === hub, 'Connect to the authorized hub');
    return s;
  };
  const feeder = (hub,node) => db.getFirstAsync('SELECT * FROM feeders WHERE hub=? AND node=?',hub,node);
  const command = id => db.getFirstAsync('SELECT * FROM commands WHERE id=?',id);
  let syncing = false;
  const scheduleWrites = new Set();
  return {
    dailySummary: (hub,start,end) => db.getAllAsync(`SELECT node,unit,count(*) cycles,sum(amount) amount
      FROM commands WHERE hub=? AND state='completed' AND created>=? AND created<? GROUP BY node,unit`,hub,start,end),
    recentCommands: (hub,limit=30) => db.getAllAsync('SELECT * FROM commands WHERE hub=? ORDER BY created DESC,id DESC LIMIT ?',hub,limit),
    unresolved: hub => db.getAllAsync("SELECT * FROM commands WHERE hub=? AND state IN ('requested','accepted','unknown') AND reviewed=0",hub),
    lastCompleted: (hub,node) => db.getFirstAsync("SELECT created FROM commands WHERE hub=? AND node=? AND state='completed' ORDER BY created DESC,id DESC LIMIT 1",hub,node),
    listFeeders: hub => db.getAllAsync(`SELECT f.hub,f.node,coalesce(l.name,f.name) name,
      coalesce(l.pond,f.pond) pond,f.reachable,f.seen,f.unit,f.maximum FROM feeders f
      LEFT JOIN labels l USING(hub,node) WHERE f.hub=? ORDER BY pond,name,node`,hub),
    async labelFeeder(hub,node,name,pond) {
      check(token(name) && token(pond) && await feeder(hub,node),'Invalid feeder label');
      await db.runAsync('INSERT OR REPLACE INTO labels VALUES(?,?,?,?)',hub,node,name,pond);
    },
    readings: (hub,node) => db.getAllAsync('SELECT * FROM readings WHERE hub=? AND node=? ORDER BY metric',hub,node),
    history(hub,node, before = {created:Number.MAX_SAFE_INTEGER,id:'~'}, limit = 30) {
      check(Number.isInteger(limit) && limit >= 1 && limit <= 100, 'Invalid history limit');
      return db.getAllAsync('SELECT * FROM commands WHERE hub=? AND node=? AND (created,id)<(?,?) ORDER BY created DESC,id DESC LIMIT ?',hub,node,before.created,before.id,limit);
    },
    recentEvents: (hub,node) => db.getAllAsync('SELECT * FROM events WHERE hub=? AND node=? ORDER BY received DESC,event DESC LIMIT 100',hub,node),
    async sync(hub) {
      const s = session(hub);
      check(!syncing,'Sync already running');
      syncing = true;
      try {
        const cursor = (await db.getFirstAsync('SELECT cursor FROM cursors WHERE hub=?',hub))?.cursor ?? null;
        const page = await bounded(signal => s.snapshot(cursor,signal));
        check(Array.isArray(page.nodes) && page.nodes.length <= 256 &&
          Array.isArray(page.events) && page.events.length <= 256 && (page.cursor === null || token(page.cursor)), 'Invalid snapshot');
        const received = now();
        await db.withExclusiveTransactionAsync(async tx => {
          await tx.runAsync('UPDATE feeders SET reachable=0 WHERE hub=?',hub);
          for (const n of page.nodes) {
            check(token(n.id) && token(n.name) && token(n.pond) && token(n.unit) &&
              typeof n.reachable === 'boolean' && Number.isSafeInteger(n.maximum) && n.maximum > 0,'Invalid feeder');
            await tx.runAsync('INSERT OR REPLACE INTO feeders VALUES(?,?,?,?,?,?,?,?)',
              hub,n.id,n.name,n.pond,Number(n.reachable),received,n.unit,n.maximum);
            const samples = n.readings ?? [];
            check(Array.isArray(samples) && samples.length <= 32,'Invalid sensor list');
            for (const r of samples) {
              check(token(r.metric) && token(r.unit) && Number.isFinite(r.value) && Number.isSafeInteger(r.observed),'Invalid reading');
              await tx.runAsync(`INSERT INTO readings VALUES(?,?,?,?,?,?,?) ON CONFLICT(hub,node,metric)
                DO UPDATE SET value=excluded.value,unit=excluded.unit,observed=excluded.observed,received=excluded.received
                WHERE excluded.observed>=readings.observed`,hub,n.id,r.metric,r.value,r.unit,r.observed,received);
            }
          }
          for (const e of page.events) {
            check(token(e.id) && token(e.node) && (e.command === null || token(e.command)) &&
              ['accepted','completed','failed'].includes(e.state) && (e.observed === null || Number.isSafeInteger(e.observed)), 'Invalid event');
            const inserted = await tx.runAsync('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?)',
              hub,e.id,e.node,e.command,e.state,e.observed,received);
            if (inserted.changes && e.command) {
              // Late acceptance cannot undo a terminal result or reopen a reviewed reservation.
              await tx.runAsync("UPDATE commands SET state=CASE WHEN reviewed=1 AND ?='accepted' THEN state ELSE ? END WHERE id=? AND hub=? AND node=? AND state IN ('requested','unknown','accepted')",
                e.state,e.state,e.command,hub,e.node);
            }
          }
          await tx.runAsync('INSERT OR REPLACE INTO cursors VALUES(?,?)',hub,page.cursor);
        });
        return page.cursor;
      } finally { syncing = false; }
    },
    async feed({hub,node,id,amount,unit}) {
      check(token(id) && token(node),'Invalid command identity');
      const prior = await command(id);
      if (prior) {
        check(prior.hub === hub && prior.node === node && prior.amount === amount && prior.unit === unit,'Command ID conflict');
        return prior;
      }
      const s = session(hub);
      quantity(amount,unit,await feeder(hub,node));
      const inserted = await db.runAsync("INSERT OR IGNORE INTO commands(id,hub,node,amount,unit,created,state) VALUES(?,?,?,?,?,?,'requested')",
        id,hub,node,amount,unit,now());
      if (!inserted.changes) {
        const existing = await command(id);
        check(existing && existing.hub === hub && existing.node === node && existing.amount === amount && existing.unit === unit,'Review the previous feed first');
        return existing;
      }
      // Only this insertion's owner dispatches. A transport exception might follow actuation.
      let state = 'unknown';
      try {
        const reply = await bounded(signal => s.feed({hub,node,id,amount,unit},signal));
        if (reply?.id === id && reply.node === node && ['accepted','completed','failed'].includes(reply.state)) state = reply.state;
      } catch { /* Reconciliation reads device evidence. */ }
      await db.runAsync("UPDATE commands SET state=? WHERE id=? AND (state='requested' OR (state='accepted' AND ? IN ('completed','failed')))",state,id,state);
      return command(id);
    },
    // Call only after the operator explicitly reviews unresolved hardware activity.
    async review(id) {
      const result = await db.runAsync("UPDATE commands SET reviewed=1 WHERE id=? AND state IN ('unknown','accepted') AND reviewed=0",id);
      check(result.changes === 1,'No unresolved result to review');
    },
    hubSchedules: hub => db.getAllAsync('SELECT * FROM schedules WHERE hub=? ORDER BY id',hub),
    listSchedules: (hub,node) => db.getAllAsync('SELECT * FROM schedules WHERE hub=? AND node=? ORDER BY id',hub,node),
    async saveSchedule({hub,node,id,days,minute,amount,unit,enabled}) {
      check(token(id) && token(node) && Number.isInteger(days) && days >= 1 && days <= 127 &&
        Number.isInteger(minute) && minute >= 0 && minute < 1440 && typeof enabled === 'boolean','Invalid schedule');
      const s = session(hub);
      check(s.scheduleSupported && s.clockValid,'Scheduling unavailable');
      quantity(amount,unit,await feeder(hub,node));
      const key = JSON.stringify([hub,node,id]);
      check(!scheduleWrites.has(key),'Schedule update in progress');
      scheduleWrites.add(key);
      const rule = {days,minute,amount,unit,enabled,zone:'Asia/Kuala_Lumpur'};
      try {
        await db.runAsync("INSERT OR REPLACE INTO schedules VALUES(?,?,?,?,'unconfirmed')",hub,node,id,JSON.stringify(rule));
        await bounded(signal => s.writeSchedule(node,id,rule,signal));
        const actual = await bounded(signal => s.readSchedule(node,id,signal));
        check(actual && Object.keys(rule).every(k => actual[k] === rule[k]),'Schedule readback differs');
        await db.runAsync("UPDATE schedules SET state='confirmed' WHERE hub=? AND node=? AND id=?",hub,node,id);
        return rule;
      } finally { scheduleWrites.delete(key); }
    }
  };
}
