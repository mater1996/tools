import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import worker from '../worker.mjs';
import template from '../template.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const base = resolve(here, '../..');
const mihomo = process.env.MIHOMO_BIN || '/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo';
const country = process.env.MIHOMO_COUNTRY_MMDB || join(process.env.HOME, 'Library/Application Support/io.github.clash-verge-rev.clash-verge-rev/Country.mmdb');

test('synthetic multi-node output preserves all rules and groups and passes mihomo offline', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cloudflare-sub-test-'));
  try {
    const token = 'x'.repeat(40);
    const nodes = [{name:'TEST-NODE-1',type:'vless',server:'node.invalid',port:443,uuid:'00000000-0000-4000-8000-000000000000',tls:true,network:'tcp',servername:'node.invalid','client-fingerprint':'chrome','reality-opts':{'public-key':'B'.repeat(42)+'A','short-id':'01'}},{name:'TEST-NODE-2',type:'http',server:'node.invalid',port:8080}];
    const start = performance.now();
    const response = await worker.fetch(new Request('https://worker.invalid/subscription?token='+token), {SUBSCRIPTION_TOKEN:token,NODES_JSON:JSON.stringify(nodes)});
    assert.equal(response.status,200);
    const body = await response.text();
    console.log(`synthetic generation: ${Buffer.byteLength(body)} bytes, ${(performance.now()-start).toFixed(2)} ms (Node, not Worker CPU)`);
    const path = join(dir,'config.yaml');
    await writeFile(path,body,{mode:0o600});
    await copyFile(country,join(dir,'Country.mmdb'));
    const audit = spawnSync('ruby',[join(here,'audit.rb'),join(base,'xray-sub-server/template.yaml'),path],{encoding:'utf8'});
    assert.equal(audit.status,0,`template audit failed: ${audit.stderr}`);
    console.log(audit.stdout.trim());
    const check = spawnSync(mihomo,['-t','-d',dir,'-f',path],{encoding:'utf8',timeout:30000});
    assert.equal(check.status,0,`mihomo test failed: ${check.stderr} ${check.stdout}`);
    assert.match(check.stdout,/test is successful/i);
    console.log('mihomo configuration test successful');
    const specialNodes = [{name:'prefix\u0085suffix',type:'http',server:'node.invalid',port:8080},{name:'prefix suffix',type:'http',server:'node.invalid',port:8081}];
    const specialResponse = await worker.fetch(new Request('https://worker.invalid/subscription?token='+token), {SUBSCRIPTION_TOKEN:token,NODES_JSON:JSON.stringify(specialNodes)});
    await writeFile(path, await specialResponse.text(), {mode:0o600});
    const specialCheck = spawnSync(mihomo,['-t','-d',dir,'-f',path],{encoding:'utf8',timeout:30000});
    assert.equal(specialCheck.status,0,`mihomo Unicode test failed: ${specialCheck.stderr} ${specialCheck.stdout}`);
    const parsed = spawnSync('ruby',['-ryaml','-rjson','-e',"p=YAML.safe_load(File.read(ARGV[0])); print JSON.generate([p['proxies'].map{|x|x['name']},p['proxy-groups'][0]['proxies']])",path],{encoding:'utf8'});
    assert.equal(parsed.status,0,parsed.stderr);
    const [parsedNames, groupNames] = JSON.parse(parsed.stdout);
    assert.deepEqual(parsedNames, specialNodes.map(n => n.name));
    for (const name of parsedNames) assert.ok(groupNames.includes(name));
    assert(!template.includes('TEST-NODE-1'));
  } finally { await rm(dir,{recursive:true,force:true}); }
});
