import { openDatabaseAsync } from 'expo-sqlite';
import { openBackend } from './service.mjs';

let active;
// Supply one adapter that manages connections for the lifetime of the app.
export function getFeederBackend(adapter) {
  if (active && active.adapter !== adapter) throw new Error('Backend already bound to a hub adapter');
  if (!active) {
    const ready = openDatabaseAsync('ikan-feeder.sqlite').then(async db => {
      try { return await openBackend(db, adapter); }
      catch (error) { await db.closeAsync(); throw error; }
    }).catch(error => { active = undefined; throw error; });
    active = {adapter, ready};
  }
  return active.ready;
}
