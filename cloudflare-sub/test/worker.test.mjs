import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';

const env = { SUBSCRIPTION_TOKEN: 'x'.repeat(40), NODES_JSON: JSON.stringify([{name:'TEST-NODE',type:'http',server:'example.invalid',port:8080}]) };
const request = (path, e = env) => worker.fetch(new Request('https://worker.invalid' + path), e);

test('only authorized subscription endpoint returns generated YAML', async () => {
  for (const path of ['/subscription', '/template.yaml?token='+env.SUBSCRIPTION_TOKEN, '/subscription?token=wrong']) {
    const response = await request(path);
    assert.notEqual(response.status, 200);
    assert.equal(response.headers.get('subscription-userinfo'), null);
  }
  const response = await request('/subscription?token='+env.SUBSCRIPTION_TOKEN);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('subscription-userinfo'), null);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const body = await response.text();
  assert.match(body, /TEST-NODE/);
  assert.match(body, /example\.invalid/);
  assert.match(body, /^allow-lan: false$/m);
  assert.doesNotMatch(body, /__NODES_/);
});

test('rejects ambiguous query parameters', async () => {
  const response = await request('/subscription?token='+env.SUBSCRIPTION_TOKEN+'&unexpected=1');
  assert.equal(response.status, 403);
});

test('node names and fields preserve replacement metacharacters literally', async () => {
  const nodes = [{ name:'node-$&', type:'http', server:'example.invalid', port:8080, username:'__NODES_LIST__' }];
  const response = await request('/subscription?token='+env.SUBSCRIPTION_TOKEN, {...env, NODES_JSON: JSON.stringify(nodes)});
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal((body.match(/node-\$&/g) || []).length, 29);
  assert.ok(body.includes('"username":"__NODES_LIST__"'));
});

test('escapes YAML line break characters in node names and values', async () => {
  const nodes = [
    { name:'prefix\u0085suffix', type:'http', server:'example.invalid', port:8080, username:'a\u2028b' },
    { name:'prefix suffix', type:'http', server:'example.invalid', port:8081 }
  ];
  const response = await request('/subscription?token='+env.SUBSCRIPTION_TOKEN, {...env, NODES_JSON: JSON.stringify(nodes)});
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.ok(!body.includes('\u0085') && !body.includes('\u2028'));
  assert.ok(body.includes('prefix\\u0085suffix'));
  assert.ok(body.includes('a\\u2028b'));
});

test('rejects invalid secrets and unsafe node entries without exposing details', async () => {
  for (const nodes of ['invalid', '[]', JSON.stringify([{ name:'DIRECT', type:'http', server:'example.invalid', port:8080 }]), JSON.stringify([{name:'TEST', type:'http', server:'example.invalid', port:8080, 'private-key':'NEVER-RETURN-THIS'}])]) {
    const response = await request('/subscription?token='+env.SUBSCRIPTION_TOKEN, {...env, NODES_JSON:nodes});
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /NEVER-RETURN-THIS/);
  }
  assert.equal((await request('/subscription?token='+env.SUBSCRIPTION_TOKEN, {...env, SUBSCRIPTION_TOKEN:'short'})).status, 403);
  assert.equal((await worker.fetch(new Request('https://worker.invalid/subscription?token='+env.SUBSCRIPTION_TOKEN,{method:'POST'}),env)).status, 404);
});
