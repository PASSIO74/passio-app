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

test('age obligatoire avant les lectures et secret de service limité à l’export', () => {
  const steps = workflow.jobs.sauvegarder.steps;
  const prevol = steps[0];
  const chiffrer = steps.find(s => s.name === 'Chiffrer');
  for (const s of [prevol, chiffrer]) {
    assert.deepEqual(Object.keys(s.env), ['DESTINATAIRE']);
    assert.equal(s.env.DESTINATAIRE, '${{ vars.SAUVEGARDE_AGE_PUBLIC }}');
    assert.doesNotMatch(s.run, /secrets\.|SUPABASE_|openssl|\.enc\b/);
  }
  assert.deepEqual(steps.filter(s => JSON.stringify(s).includes('SUPABASE_SERVICE_ROLE_KEY')), [step]);
  assert.doesNotMatch(JSON.stringify(workflow), /SAUVEGARDE_PASSPHRASE/);
  for (const [destinataire, succes] of [['', false], ['INVALIDE', false], ['SYNTHETIQUE', true]]) {
    const env = { PATH: '/usr/bin:/bin', DESTINATAIRE: destinataire };
    for (const k of ['SystemRoot', 'WINDIR']) if (process.env[k]) env[k] = process.env[k];
    // Aucun paquet installé. age simulé rejette tout autre destinataire.
    const script = `sudo(){ :; }
age(){ echo "$2" >&2; [[ "$1" == -r && "$2" == SYNTHETIQUE ]]; }
` + prevol.run;
    const r = spawnSync(bash, ['--noprofile', '--norc', '-c', script], {
      env, encoding: 'utf8', windowsHide: true, timeout: 5000,
    });
    assert.ifError(r.error);
    assert.equal(r.status, succes ? 0 : 1, r.stderr);
    if (!succes) assert.match(r.stdout, /::error/);
    assert.doesNotMatch(r.stdout + r.stderr, /INVALIDE|SYNTHETIQUE/);
  }
});

test('un échec de tar ou de age et une sortie vide empêchent la sélection de l’artefact', t => {
  const chiffrer = workflow.jobs.sauvegarder.steps.find(s => s.name === 'Chiffrer');
  for (const cas of ['tar', 'age', 'vide', 'succes']) {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'passio-age-'));
    t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
    const env = { PATH: '/usr/bin:/bin', DESTINATAIRE: 'SYNTHETIQUE', CAS: cas,
      GITHUB_ENV: 'variables', GITHUB_STEP_SUMMARY: 'resume' };
    for (const k of ['SystemRoot', 'WINDIR']) if (process.env[k]) env[k] = process.env[k];
    const script = `date(){ echo 2026-09-10; }
tar(){ echo exemple; [[ "$CAS" != tar ]]; }
age(){
  [[ "$1" == -r && "$2" == SYNTHETIQUE && "$3" == -o ]] || return 1
  read -r ligne
  if [[ "$CAS" == vide ]]; then : > "$4"; else echo simulation > "$4"; fi
  [[ "$CAS" != age ]]
}
rm(){ :; }
` + chiffrer.run;
    const r = spawnSync(bash, ['--noprofile', '--norc', '-c', script], {
      cwd, env, encoding: 'utf8', windowsHide: true, timeout: 5000,
    });
    assert.ifError(r.error);
    assert.equal(r.status, cas === 'succes' ? 0 : 1, cas + r.stderr);
    const fichier = path.join(cwd, 'variables');
    if (cas === 'succes') assert.equal(fs.readFileSync(fichier, 'utf8').trim(), 'nom=passio-sauvegarde-2026-09-10.tar.gz.age');
    else assert.equal(fs.existsSync(fichier), false);
  }
});

test('le digest reconnaît le dépôt age et les anciens dépôts enc avec médias', async () => {
  const steps = workflow.jobs.sauvegarder.steps;
  const chiffrement = steps.find(s => s.name === 'Chiffrer');
  const depot = steps.find(s => String(s.uses).startsWith('actions/upload-artifact@'));
  const noms = [...chiffrement.run.matchAll(/^\s*nom="([^"]+)"/gm)].map(m => m[1].replace('$(date -u +%F)', '2026-09-10'));
  assert.deepEqual(noms, ['passio-sauvegarde-2026-09-10.tar.gz.age']);
  const runs = [{ id: 1, branche: 'main', event: 'schedule', conclusion: 'success' }];
  for (const nom of [...noms, 'passio-sauvegarde-2026-09-10.tar.gz.enc']) {
    const name = depot.with.name.replace('${{ env.PREFIXE_MEDIAS }}', 'medias-').replace('${{ env.nom }}', nom);
    const fichier = { name, expired: false, size_in_bytes: 123, created_at: '2026-09-10', expires_at: '2026-10-10' };
    const media = await derniereArchiveMedias(runs, async () => ({ artifacts: [fichier] }), Date.parse('2026-09-11'));
    assert.equal(media.etat, 'recente');
    const sansMedias = await derniereArchiveMedias(runs, async () => ({ artifacts: [{ ...fichier, name: nom }] }), Date.parse('2026-09-11'));
    assert.equal(sansMedias.etat, 'absente');
  }
});
