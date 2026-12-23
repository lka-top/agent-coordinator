'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {inspect, summarize, main, read} = require('./check.cjs');
const load = n => read(path.join(__dirname,'../examples',n+'.yaml')).value;
const now = Date.parse('2026-01-01T01:00:00Z');
const sample = () => ({observed_at:'2026-01-01T00:59:30Z',windows:[80,9].map(remaining_pct =>
  ({remaining_pct, reset_at:'2026-01-02T00:00:00Z'}))});
test('example never enables slots',()=>assert.equal(main(['--examples']).enabled,0));
test('reject duplicate and incompatible profiles',()=>{
  const a=load('accounts'), m=load('models');
  a.slots[0].enabled=a.slots[1].enabled=true;
  a.slots[1].codex_home=a.slots[0].codex_home;
  assert.throws(()=>inspect(a,m),/DUPLICATE_PROFILE/);
  a.slots[0].models=['visual'];
  assert.throws(()=>inspect(a,m),/CHANNEL/);
});
test('reject duplicate aliases and unsupported route',()=>{
  const a=load('accounts'),m=load('models');
  a.slots.push(a.slots[0]);
  assert.throws(()=>inspect(a,m),/SLOT/);
  m.routes.L4[0].effort='low';
  assert.throws(()=>inspect(a,m),/ROUTE/);
});
test('filter placeholders per slot',()=>{
  const a=load('accounts'),m=load('models');
  a.slots[0].enabled=true;
  m.models.general.model_id='demo';
  assert.deepEqual(inspect(a,m).excluded,[[2]]);
});
test('check all windows and exhaustion',()=>{
  const row=sample();
  assert.equal(summarize(row,now,60).min_remaining_pct,9);
  row.windows[0].remaining_pct=0;
  assert.equal(summarize(row,now,60).status,'exhausted');
});
test('unknown on missing, future, stale, invalid or reset observations',()=>{
  const row=sample();
  for (const [s,t] of [[null,now],[row,now-35000],[row,now+30000],[{...row,windows:[]},now]])
    assert.equal(summarize(s,t,60).status,'unknown');
  row.windows[1].reset_at=new Date(now).toISOString();
  assert.equal(summarize(row,now,60).status,'unknown');
  row.windows[0].remaining_pct=-1;
  assert.equal(summarize(row,now,60).status,'unknown');
});
test('private snapshot summary contains no profile, raw slot or extra fields',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quota-check-test-'));
  try {
    const a=load('accounts'),m=load('models');
    a.slots[0].enabled=true;
    const row=sample();
    row.observed_at=new Date().toISOString();
    row.windows.forEach(w=>w.reset_at=new Date(Date.now()+60000).toISOString());
    for (const [name,value] of Object.entries({accounts:a,models:m,snapshot:{version:1,slots:{'codex-a':row},extra:'PRIVATE_TEST'}}))
      fs.writeFileSync(path.join(dir,name+'.yaml'),JSON.stringify(value));
    const result=main(['--config',dir,'--snapshot',path.join(dir,'snapshot.yaml'),'--max-age-sec','60']);
    assert.equal(result.slots[0].min_remaining_pct,9);
    assert.doesNotMatch(JSON.stringify(result),/codex|PRIVATE_TEST/);
  } finally {
    for (const name of ['accounts','models','snapshot']) {
      const file=path.join(dir,name+'.yaml');
      if(fs.existsSync(file))fs.unlinkSync(file);
    }
    fs.rmdirSync(dir);
  }
});
