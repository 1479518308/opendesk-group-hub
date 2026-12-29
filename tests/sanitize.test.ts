import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets, sanitizeSetting } from '../src/sanitize.js';

test('redacts secret keys and inline secret values', () => {
  const output = redactSecrets({
    api_key: 'secret',
    access_token: 'token',
    nested: {
      password: 'Bearer abc.def',
      message: 'using sk-1234567890abcdef',
      ok: 1,
    },
  });
  assert.deepEqual(output, {
    api_key: '[REDACTED]',
    access_token: '[REDACTED]',
    nested: {
      password: '[REDACTED]',
      message: 'using [REDACTED]',
      ok: 1,
    },
  });
});

test('token counters remain numeric and are not mistaken for secrets', () => {
  const output = redactSecrets({
    input_tokens: 10,
    output_tokens: 20,
    cache_read_input_tokens: 30,
    total_tokens: 40,
    max_tokens: 50,
  });
  assert.deepEqual(output, {
    input_tokens: 10,
    output_tokens: 20,
    cache_read_input_tokens: 30,
    total_tokens: 40,
    max_tokens: 50,
  });
});

test('sanitized runtime setting enables project board and disables gate', () => {
  const output: any = sanitizeSetting({ providers: [], applications: {} });
  assert.equal(output.applications.agentoffice.projectBoard.enabled, true);
  assert.equal(output.applications.agentgate.enabled, false);
});
