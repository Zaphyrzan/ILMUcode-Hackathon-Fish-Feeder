import { openDatabaseSync } from 'expo-sqlite';
import { createSimulator } from '@ikan/backend/simulator.mjs';

// Separate from the phone's cached commands. Reconnecting can recover a lost
// acknowledgement even when the tester restarts the app between the two steps.
let db;
function ledger() {
  if (!db) {
    const connection = openDatabaseSync('ikan-simulator-ledger.sqlite');
    connection.execSync(
      'CREATE TABLE IF NOT EXISTS cycles (seq INTEGER PRIMARY KEY, command TEXT UNIQUE NOT NULL, node TEXT NOT NULL, observed INTEGER NOT NULL)',
    );
    connection.execSync(
      'CREATE TABLE IF NOT EXISTS rules (node TEXT,id TEXT,rule TEXT,PRIMARY KEY(node,id))',
    );
    db = connection;
  }
  return db;
}

export const demoHub = createSimulator(
  {
    saveRule(node, id, rule) {
      ledger().runSync(
        'INSERT OR REPLACE INTO rules VALUES(?,?,?)',
        node,
        id,
        JSON.stringify(rule),
      );
    },
    readRule(node, id) {
      const row = ledger().getFirstSync(
        'SELECT rule FROM rules WHERE node=? AND id=?',
        node,
        id,
      );
      return row && JSON.parse(row.rule);
    },
    record(id, node) {
      ledger().runSync(
        'INSERT OR IGNORE INTO cycles(command,node,observed) VALUES(?,?,?)',
        id,
        node,
        Date.now(),
      );
    },
    page(offset) {
      return ledger().getAllSync(
        "SELECT CAST(seq AS TEXT) id,command,node,observed,'completed' state FROM cycles WHERE seq>? ORDER BY seq LIMIT 128",
        offset,
      );
    },
  },
  [
    {
      id: 'demo-node',
      name: 'Feeder A',
      pond: 'Pond 1',
      reachable: true,
      unit: 'g',
      maximum: 100,
    },
    {
      id: 'demo-b',
      name: 'Feeder B',
      pond: 'Pond 1',
      reachable: true,
      unit: 'g',
      maximum: 100,
    },
    {
      id: 'demo-c',
      name: 'Feeder C',
      pond: 'Pond 2',
      reachable: false,
      unit: 'g',
      maximum: 100,
    },
  ],
);
demoHub.disconnect();
export const DEMO_HUB = 'demo-hub';
