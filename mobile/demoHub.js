import { openDatabaseSync } from 'expo-sqlite';
import { createSimulator } from './backend/simulator.mjs';

// Separate from the phone's cached commands. Reconnecting can recover a lost
// acknowledgement even when the tester restarts the app between the two steps.
let db;
function ledger() {
  if (!db) {
    const connection = openDatabaseSync('ikan-simulator-ledger.sqlite');
    connection.execSync('CREATE TABLE IF NOT EXISTS cycles (seq INTEGER PRIMARY KEY, command TEXT UNIQUE NOT NULL, node TEXT NOT NULL, observed INTEGER NOT NULL)');
    db = connection;
  }
  return db;
}

export const demoHub = createSimulator({
  record(id,node) {
    ledger().runSync('INSERT OR IGNORE INTO cycles(command,node,observed) VALUES(?,?,?)',id,node,Date.now());
  },
  page(offset) {
    return ledger().getAllSync("SELECT CAST(seq AS TEXT) id,command,node,observed,'completed' state FROM cycles WHERE seq>? ORDER BY seq LIMIT 128",offset);
  }
});
demoHub.disconnect();
export const DEMO_HUB = 'demo-hub';
