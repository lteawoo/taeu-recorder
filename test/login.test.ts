import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isLoginUrl } from '../src/session.ts'

test('classifies sign-in endpoints without reading unrelated query values as login evidence', () => {
  const site = 'https://store.example'
  for (const path of ['/login', '/ko/sign-in', '/signin?x=1', '/sso']) assert.ok(isLoginUrl(site + path, site))
  assert.ok(isLoginUrl('https://auth.example/oauth/authorize', site))
  for (const url of ['https://cdn.example/author', 'https://cdn.example/products?next=/login', 'https://login.example/register', site + '/login/reset-password']) {
    assert.equal(isLoginUrl(url, site), false, url)
  }
})
