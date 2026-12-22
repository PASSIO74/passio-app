import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {parse} from './lib/yaml-mini.mjs';
import {decide} from './lib/expression-github.mjs';
import {derniereArchiveMedias} from '../../scripts/digest.mjs';
const workflow=parse(fs.readFileSync(new URL('../../.github/workflows/sauvegarde.yml',import.meta.url),'utf8'));
const step=workflow.jobs.sauvegarder.steps.find(s=>String(s.run).includes('node scripts/sauvegarde-donnees.js --sortie'));
const bash=process.platform==='win32'?'C:/Program Files/Git/bin/bash.exe':'bash';
for(const c of [
  {event:'schedule',day:'2',requested:undefined,media:false},
  {event:'schedule',day:'7',requested:undefined,media:true},
  {event:'schedule',day:'2',requested:true,media:false},
  {event:'schedule',day:'3',media:false},
  {event:'schedule',day:'3',extra:'false',media:false},
  {event:'schedule',day:'3',extra:'true',media:true},
  {event:'schedule',day:'4',extra:'true',media:false},
  {event:'workflow_dispatch',day:'3',extra:'true',requested:false,media:false},
  {event:'workflow_dispatch',day:'2',requested:undefined,media:false},
  {event:'workflow_dispatch',day:'2',requested:false,media:false},
  {event:'workflow_dispatch',day:'2',requested:true,media:true},
  {event:'workflow_dispatch',day:'7',requested:false,media:true},
])test(`sauvegarde ${c.event}, jour ${c.day}, option ${c.requested}, mercredi ${c.extra} : médias ${c.media}`,()=>{
  const ctx={github:{event_name:c.event},inputs:{avec_medias:c.requested},vars:{SAUVEGARDE_MEDIAS_MERCREDI:c.extra}};
  assert.match(step.env.MEDIAS_DEMANDES,/^\$\{\{[\s\S]*\}\}$/);
  const requested=decide(step.env.MEDIAS_DEMANDES.slice(3,-2).trim(),ctx);
  // Execute the real shell step, with only date and node replaced. No exporter runs.
  const prelude=`date(){ printf '%s\\n' '${c.day}'; }; node(){ printf '%s\\n' "$@"; };\n`;
  const env={PATH:'/usr/bin:/bin',SUPABASE_SERVICE_ROLE_KEY:'SYNTHETIC_ONLY',MEDIAS_DEMANDES:String(requested)};
  env.MERCREDI_ACTIF=String(decide(step.env.MERCREDI_ACTIF.slice(3,-2).trim(),ctx));
  for(const k of ['SystemRoot','WINDIR'])if(process.env[k])env[k]=process.env[k];
  const r=spawnSync(bash,['--noprofile','--norc','-c',prelude+step.run],{env,encoding:'utf8',timeout:5000,windowsHide:true,maxBuffer:65536});
  assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/),['scripts/sauvegarde-donnees.js','--sortie','sauvegarde','--avec-comptes',...(c.media?['--avec-medias']:[])]);
});
test('option manuelle désactivée par défaut, cible main protégée et chiffrement conservé',()=>{
  const input=workflow.on.workflow_dispatch.inputs.avec_medias;
  assert.equal(input.type,'boolean');assert.equal(String(input.default),'false');
  for(const [event,ref,allowed]of[['workflow_dispatch','refs/heads/main',true],['workflow_dispatch','refs/heads/autre',false],['schedule','refs/heads/main',true]])assert.equal(decide(workflow.jobs.sauvegarder.if,{github:{event_name:event,ref}}),allowed);
  const encrypt=workflow.jobs.sauvegarder.steps.find(s=>s.name==='Chiffrer'),upload=workflow.jobs.sauvegarder.steps.find(s=>String(s.uses).startsWith('actions/upload-artifact@'));
  assert.match(encrypt.run,/age -r/);assert.equal(upload.with.path,'${{ env.nom }}');
  assert.equal(upload.with.name,'${{ env.PREFIXE_MEDIAS }}${{ env.nom }}');
  assert.equal(String(upload.with['retention-days']),'30');
});

test('seule une vérification réussie avec index marque l’artefact médias', t => {
  const controle = workflow.jobs.sauvegarder.steps.find(s => String(s.run).includes('--verifier sauvegarde'));
  const env = { PATH: '/usr/bin:/bin', GITHUB_ENV: 'variables', GITHUB_STEP_SUMMARY: 'resume' };
  for (const k of ['SystemRoot', 'WINDIR']) if (process.env[k]) env[k] = process.env[k];
  for (const [index, statut] of [[false, 0], [true, 0], [true, 1]]) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'passio-marque-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    fs.mkdirSync(path.join(cwd, 'sauvegarde'));
    if (index) fs.writeFileSync(path.join(cwd, 'sauvegarde', '_storage_index.json'), '{}');
    const script = `node(){ return ${statut}; };\n` + controle.run;
    const r = spawnSync(bash, ['--noprofile', '--norc', '-c', script], {
      cwd, env, encoding: 'utf8', windowsHide: true, timeout: 5000,
    });
    assert.ifError(r.error);
    assert.equal(r.status, statut, r.stderr);
    const fichier = path.join(cwd, 'variables');
    assert.equal(fs.existsSync(fichier) ? fs.readFileSync(fichier, 'utf8').trim() : '',
      index && statut === 0 ? 'PREFIXE_MEDIAS=medias-' : '');
  }
});

test('le digest reconnaît les deux noms réellement produits par le workflow sans modifier le fichier chiffré', async () => {
  const steps = workflow.jobs.sauvegarder.steps;
  const chiffrement = steps.find(s => s.name === 'Chiffrer');
  const depot = steps.find(s => String(s.uses).startsWith('actions/upload-artifact@'));
  const noms = [...chiffrement.run.matchAll(/^\s*nom="([^"]+)"/gm)].map(m => m[1].replace('$(date -u +%F)', '2026-09-10'));
  assert.deepEqual(noms, ['passio-sauvegarde-2026-09-10.tar.gz.age', 'passio-sauvegarde-2026-09-10.tar.gz.enc']);
  const runs = [{ id: 1, branche: 'main', event: 'schedule', conclusion: 'success' }];
  for (const nom of noms) {
    const name = depot.with.name.replace('${{ env.PREFIXE_MEDIAS }}', 'medias-').replace('${{ env.nom }}', nom);
    const fichier = { name, expired: false, size_in_bytes: 123, created_at: '2026-09-10', expires_at: '2026-10-10' };
    const media = await derniereArchiveMedias(runs, async () => ({ artifacts: [fichier] }), Date.parse('2026-09-11'));
    assert.equal(media.etat, 'recente');
  }
});
