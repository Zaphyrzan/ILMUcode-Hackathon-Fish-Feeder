// Development-only adapter. Import explicitly in tests or demo builds.
export function createSimulator(archive, inventory) {
  const hub = 'demo-hub';
  const node = 'demo-node';
  const nodes = inventory ?? [
    {
      id: node,
      name: 'Demo feeder',
      pond: 'Demo pond',
      reachable: true,
      unit: 'g',
      maximum: 100,
    },
  ];
  const events = [];
  const receipts = new Map();
  const schedules = new Map();
  let connected = true;
  let generation = 0;
  let drop = false;
  return {
    disconnect() {
      connected = false;
      generation++;
    },
    reconnect() {
      connected = true;
    },
    dropNextReply() {
      drop = true;
    },
    get dispenses() {
      return receipts.size;
    },
    session() {
      if (!connected) return null;
      const epoch = generation;
      function requireLink(signal) {
        if (!connected || generation !== epoch || signal.aborted)
          throw new Error('Session closed');
      }
      return {
        hub,
        authorized: true,
        scheduleSupported: true,
        clockValid: true,
        async snapshot(cursor, signal) {
          requireLink(signal);
          const start = Number(cursor ?? 0);
          const batch = archive
            ? archive.page(start)
            : events.slice(start, start + 128);
          return { nodes, events: batch, cursor: String(start + batch.length) };
        },
        async feed(c, signal) {
          requireLink(signal);
          const target = nodes.find((n) => n.id === c.node);
          if (
            !target?.reachable ||
            c.hub !== hub ||
            c.unit !== target.unit ||
            !Number.isInteger(c.amount) ||
            c.amount < 1 ||
            c.amount > target.maximum
          )
            throw new Error('Invalid dispense');
          const node = c.node;
          const receipt = { id: c.id, node, state: 'completed' };
          if (archive) {
            archive.record(c.id, node);
          } else if (!receipts.has(c.id)) {
            receipts.set(c.id, receipt);
            events.push({
              id: String(events.length + 1),
              command: c.id,
              node,
              state: 'completed',
              observed: Date.now(),
            });
          }
          if (drop) {
            drop = false;
            throw new Error('Reply lost');
          }
          return receipt;
        },
        async writeSchedule(n, id, rule, signal) {
          requireLink(signal);
          if (!nodes.some((f) => f.id === n && f.reachable))
            throw new Error('Unavailable node');
          if (archive?.saveRule) archive.saveRule(n, id, rule);
          else schedules.set(JSON.stringify([n, id]), { ...rule });
        },
        async readSchedule(n, id, signal) {
          requireLink(signal);
          return archive?.readRule
            ? archive.readRule(n, id)
            : schedules.get(JSON.stringify([n, id]));
        },
      };
    },
  };
}
