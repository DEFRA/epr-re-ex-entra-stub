import { load } from 'cheerio'
import { decodeJwt } from 'jose'
import { createHash } from 'node:crypto'

import { createServer } from '../server.js'
import { statusCodes } from '../common/constants/status-codes.js'

const redirectUri = 'http://localhost:3000/auth/callback/entra'

/** @param {Record<string, string>} [extra] */
const authorizeUrl = (extra = {}) =>
  `/authorize?${new URLSearchParams({
    client_id: 'clientId',
    redirect_uri: redirectUri,
    scope: 'openid profile email offline_access api://clientId/.default',
    response_type: 'code',
    state: 'the-state',
    ...extra
  })}`

const pkceChallengeOf = (verifier) =>
  createHash('sha256').update(verifier).digest('base64url')

describe('#authorize and #token', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  /** @param {Record<string, string>} [extra] */
  const signIn = (extra) =>
    server.inject({
      method: 'POST',
      url: authorizeUrl(extra),
      payload: { username: 'ea@test.gov.uk', password: 'pass' }
    })

  /** @param {Record<string, string>} [extra] */
  const exchange = (code, extra = {}) =>
    server.inject({
      method: 'POST',
      url: '/token',
      payload: {
        client_id: 'clientId',
        client_secret: 'test',
        grant_type: 'authorization_code',
        code,
        ...extra
      }
    })

  /** The code and state a form_post page posts back, and where to. */
  const formPostOf = (result) => {
    const $ = load(result)
    const form = $('form')
    return {
      method: form.attr('method'),
      action: form.attr('action'),
      code: form.find('input[name="code"]').attr('value'),
      state: form.find('input[name="state"]').attr('value')
    }
  }

  test('Should return the code in the query string when no response mode is asked for', async () => {
    const { statusCode, headers } = await signIn()

    const location = new URL(headers.location)

    expect(statusCode).toBe(statusCodes.found)
    expect(`${location.origin}${location.pathname}`).toBe(redirectUri)
    expect(location.searchParams.get('state')).toBe('the-state')
    expect(location.searchParams.get('code')).toEqual(expect.any(String))
  })

  test('Should post the code and state back to the client for form_post, keeping them out of the address', async () => {
    const { statusCode, result } = await signIn({ response_mode: 'form_post' })

    expect(statusCode).toBe(statusCodes.ok)
    expect(formPostOf(result)).toEqual({
      method: 'POST',
      action: redirectUri,
      code: expect.any(String),
      state: 'the-state'
    })
  })

  test('Should post the code back for a user already signed in at the stub', async () => {
    const { headers } = await signIn()
    const sessionCookie = headers['set-cookie']
      .find((cookie) => cookie.startsWith('sessionId='))
      .split(';')[0]

    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: authorizeUrl({ response_mode: 'form_post' }),
      headers: { cookie: sessionCookie }
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(formPostOf(result).state).toBe('the-state')
  })

  test('Should return an ID token carrying the nonce sent to the authorize endpoint', async () => {
    const { result } = await signIn({
      response_mode: 'form_post',
      nonce: 'the-nonce'
    })

    const { statusCode, result: tokens } = await exchange(
      formPostOf(result).code
    )
    const idToken = decodeJwt(tokens.id_token)

    expect(statusCode).toBe(statusCodes.ok)
    expect(tokens.access_token).toEqual(expect.any(String))
    expect(idToken).toEqual(
      expect.objectContaining({
        aud: 'clientId',
        iss: 'https://login.microsoftonline.com/tenantId/v2.0',
        nonce: 'the-nonce',
        preferred_username: 'ea@test.gov.uk'
      })
    )
  })

  test('Should return an ID token without a nonce when none was sent', async () => {
    const { headers } = await signIn()

    const { result: tokens } = await exchange(
      new URL(headers.location).searchParams.get('code')
    )

    expect(decodeJwt(tokens.id_token)).not.toHaveProperty('nonce')
  })

  test('Should exchange a code issued with a PKCE challenge only for its verifier', async () => {
    const verifier =
      'a-verifier-long-enough-to-be-a-real-pkce-code-verifier-0123'
    const { result } = await signIn({
      response_mode: 'form_post',
      code_challenge: pkceChallengeOf(verifier),
      code_challenge_method: 'S256'
    })

    const { statusCode } = await exchange(formPostOf(result).code, {
      code_verifier: verifier
    })

    expect(statusCode).toBe(statusCodes.ok)
  })

  test.each([
    { when: 'wrong', verifier: { code_verifier: 'the-wrong-verifier' } },
    { when: 'missing', verifier: {} }
  ])(
    'Should refuse a code issued with a PKCE challenge when the verifier is $when',
    async ({ verifier }) => {
      const { result } = await signIn({
        code_challenge: pkceChallengeOf('the-right-verifier'),
        code_challenge_method: 'S256',
        response_mode: 'form_post'
      })

      const { statusCode } = await exchange(formPostOf(result).code, verifier)

      expect(statusCode).toBe(statusCodes.badRequest)
    }
  )
})

describe('#v2.0 discovery and signin-oidc redirect', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should serve the same discovery document at the root and /v2.0 paths', async () => {
    const root = await server.inject('/.well-known/openid-configuration')
    const v2 = await server.inject('/v2.0/.well-known/openid-configuration')

    expect(root.statusCode).toBe(statusCodes.ok)
    expect(v2.statusCode).toBe(statusCodes.ok)
    expect(v2.result).toEqual(root.result)
    expect(v2.result).toHaveProperty('authorization_endpoint')
  })

  test('Should accept the /signin-oidc redirect_uri', async () => {
    const { statusCode } = await server.inject(
      authorizeUrl({ redirect_uri: 'http://localhost:3000/signin-oidc' })
    )

    expect(statusCode).toBe(statusCodes.ok)
  })

  test('Should refuse an unknown redirect_uri', async () => {
    const { statusCode } = await server.inject(
      authorizeUrl({ redirect_uri: 'http://evil.example.com/signin-oidc' })
    )

    expect(statusCode).toBe(statusCodes.badRequest)
  })
})

describe('#logout', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should redirect to an allowed post_logout_redirect_uri and clear the session', async () => {
    const { statusCode, headers } = await server.inject(
      '/oauth2/v2.0/logout?post_logout_redirect_uri=http://localhost:3000/signed-out'
    )

    expect(statusCode).toBe(statusCodes.found)
    expect(headers.location).toBe('http://localhost:3000/signed-out')
    expect(
      headers['set-cookie'].some((cookie) => cookie.startsWith('sessionId='))
    ).toBe(true)
  })

  test('Should refuse an unknown post_logout_redirect_uri', async () => {
    const { statusCode } = await server.inject(
      '/oauth2/v2.0/logout?post_logout_redirect_uri=http://evil.example.com/signed-out'
    )

    expect(statusCode).toBe(statusCodes.badRequest)
  })

  test('Should refuse a missing post_logout_redirect_uri', async () => {
    const { statusCode } = await server.inject('/oauth2/v2.0/logout')

    expect(statusCode).toBe(statusCodes.badRequest)
  })

  test('Should still serve the client-scoped logout path', async () => {
    const { statusCode, headers } = await server.inject(
      '/clientId/logout?post_logout_redirect_uri=http://localhost:3000/signed-out'
    )

    expect(statusCode).toBe(statusCodes.found)
    expect(headers.location).toBe('http://localhost:3000/signed-out')
  })
})
