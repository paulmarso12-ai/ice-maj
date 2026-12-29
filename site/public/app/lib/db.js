// Site ICE : même base que l'extension quand elle est là (par pont.html), sinon celle de ce navigateur.
import { db as local, uid } from './db-local.js';
const site = window.iceSite, d = op => (...a) => site.rpc('db.' + op, a);
export { uid };
export const dbLocale = local;
export const db = site.ext ? { put: d('put'), get: d('get'), all: d('all'), del: d('del'), clear: d('clear'), putMany: d('putMany') } : local;
