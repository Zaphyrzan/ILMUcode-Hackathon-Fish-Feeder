// Development-only adapter. Import explicitly in tests or demo builds.
export function createSimulator() {
  const hub = 'demo-hub';
  const node = 'demo-node';
  const events = [];
  const receipts = new Map();
  const schedules = new Map();
  let connected = true;
  let generation = 0;
  let drop = false;
  return {
    disconnect() { connected = false; generation++; },
    reconnect() { connected = true; },
    dropNextReply() { drop = true; },
    get dispenses() { return receipts.size; },
    session() {
      if (!connected) return null;
      const epoch = generation;
      function requireLink(signal) {
        if (!connected || generation !== epoch || signal.aborted) throw new Error('Session closed');
      }
      return {
        hub, authorized:true, scheduleSupported:true, clockValid:true,
        async snapshot(cursor,signal) {
          requireLink(signal);
          const start = Number(cursor ?? 0);
          const batch = events.slice(start,start+128);
          return {nodes:[{id:node,name:'Demo feeder',pond:'Demo pond',reachable:true,unit:'g',maximum:100}],
            events:batch,cursor:String(start+batch.length)};
        },
        async feed(c,signal) {
          requireLink(signal);
          if (c.node !== node || c.hub !== hub || c.unit !== 'g' || !Number.isInteger(c.amount) || c.amount < 1 || c.amount > 100) throw new Error('Invalid dispense');
          if (!receipts.has(c.id)) {
            receipts.set(c.id,{id:c.id,node,state:'completed'});
            events.push({id:String(events.length+1),command:c.id,node,state:'completed',observed:Date.now()});
          }
          if (drop) { drop = false; throw new Error('Reply lost'); }
          return receipts.get(c.id);
        },
        async writeSchedule(n,id,rule,signal) { requireLink(signal); if(n !== node) throw new Error('Unknown node'); schedules.set(id,{...rule}); },
        async readSchedule(n,id,signal) { requireLink(signal); return n === node ? schedules.get(id) : null; }
      };
    }
  };
}
