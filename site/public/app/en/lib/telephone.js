// Site ICE : les photos du téléphone passent par l'extension quand elle est là (c'est elle qui les reçoit), sinon par le site.
import * as local from './telephone-local.js';
const site = window.iceSite, f = nom => site.ext ? (...a) => site.rpc('tel.' + nom, a) : local[nom];
export const telDispo = local.telDispo;
export const lienTel = f('lienTel'), changerLienTel = f('changerLienTel'), recevoirTel = f('recevoirTel'), photosTelRecues = f('photosTelRecues'), nbTelRecues = f('nbTelRecues'), oublierTelRecues = f('oublierTelRecues');
