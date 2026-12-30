import Boom from '@hapi/boom'
import { randomUUID } from 'node:crypto'
import { authCodes } from '../common/auth-codes.js'
import { clients } from '../common/clients.js'
import { users } from '../common/users.js'
import { statusCodes } from '../common/constants/status-codes.js'
import { oidcConfig } from '../common/oidc-config.js'

const sessions = {}

const assertIsValidQuery = (query) => {
  const client = clients.find((c) => c.id === query.client_id)

  if (!client) {
    throw Boom.badRequest('Invalid client_id')
  }

  if (!client.redirectURIs.includes(query.redirect_uri)) {
    throw Boom.badRequest('Invalid redirect_uri')
  }

  if (typeof query.scope !== 'string') {
    throw Boom.badRequest('Invalid scope parameter type')
  }

  console.log('Scopes: ' + query.scope)
  for (const scope of query.scope.split(' ')) {
    if (!client.scopes.includes(scope)) {
      throw Boom.badRequest(`Invalid scope: ${scope}`)
    }
  }

  if (!query.state) {
    throw Boom.badRequest('Missing state parameter')
  }
}

/**
 * Issues a code for the user and returns it to the client the way the client
 * asked: as a form posted back for `form_post`, otherwise in the query string.
 * The code remembers the nonce and PKCE challenge, for the token endpoint.
 */
const respondWithCode = (request, h, user) => {
  const {
    client_id: clientId,
    scope,
    redirect_uri: redirectUri,
    state,
    nonce,
    code_challenge: codeChallenge,
    response_mode: responseMode
  } = request.query
  const code = randomUUID()

  authCodes[code] = { clientId, scope, user, nonce, codeChallenge }

  if (responseMode === 'form_post') {
    return h.view('views/form-post', {
      action: redirectUri,
      fields: { code, state }
    })
  }

  return h.redirect(`${redirectUri}?code=${code}&state=${state}`)
}

export const authorizeGet = {
  method: /** @type {const} */ ('GET'),
  path: '/authorize',
  handler(request, h) {
    assertIsValidQuery(request.query)

    if (request.query.response_type !== 'code') {
      throw Boom.badRequest('Unsupported response_type')
    }

    const session = sessions[request.state.sessionId]

    if (session) {
      return respondWithCode(request, h, session.user)
    }

    return h.view('views/authorize', {
      pageTitle: 'Login',
      heading: 'Login'
    })
  }
}

export const logoutGet = {
  method: /** @type {const} */ ('GET'),
  path: '/{clientId}/logout',
  handler(request, h) {
    const { params } = request
    const { clientId } = params

    const client = clients.find((c) => c.id === clientId)

    if (!client) {
      throw Boom.badRequest('Invalid client_id')
    }

    const validatedRedirectUri = client.postLogoutRedirectURIs.find(
      (uri) => uri === request.query.post_logout_redirect_uri
    )

    if (!validatedRedirectUri) {
      throw Boom.badRequest('Invalid post_logout_redirect_uri')
    }

    h.unstate('session', { path: '/' })
    h.unstate('sessionId', { path: '/' })

    return h.redirect(validatedRedirectUri)
  }
}

/**
 * The path Entra ID serves sign-out at, and the one EPR clients build from
 * their authority. It carries no client_id, so the redirect URI is checked
 * against every registered client's allowlist rather than one client's.
 */
export const logoutGetV2 = {
  method: /** @type {const} */ ('GET'),
  path: '/oauth2/v2.0/logout',
  handler(request, h) {
    const validatedRedirectUri = clients
      .flatMap((client) => client.postLogoutRedirectURIs)
      .find((uri) => uri === request.query.post_logout_redirect_uri)

    if (!validatedRedirectUri) {
      throw Boom.badRequest('Invalid post_logout_redirect_uri')
    }

    h.unstate('session', { path: '/' })
    h.unstate('sessionId', { path: '/' })

    return h.redirect(validatedRedirectUri)
  }
}

const oidcConfigHandler = (_request, h) => {
  console.log(oidcConfig)
  return h.response(oidcConfig).code(statusCodes.ok)
}

export const oidcConfigGet = {
  method: /** @type {const} */ ('GET'),
  path: '/.well-known/openid-configuration',
  handler: oidcConfigHandler
}

export const oidcConfigGetV2 = {
  method: /** @type {const} */ ('GET'),
  path: '/v2.0/.well-known/openid-configuration',
  handler: oidcConfigHandler
}

export const authorizePost = {
  method: /** @type {const} */ ('POST'),
  path: '/authorize',
  handler(request, h) {
    assertIsValidQuery(request.query)

    const { username, password } = request.payload

    console.log('Username: ' + username)

    const user = users.find(
      (u) => u.username === username && u.password === password
    )

    if (!user) {
      return h.view('views/authorize', {
        pageTitle: 'Login',
        heading: 'Login',
        validationErrors: [
          {
            text: 'Invalid email or password',
            href: '#username'
          }
        ]
      })
    }

    const sessionId = randomUUID()

    sessions[sessionId] = { user }

    h.state('sessionId', sessionId)

    return respondWithCode(request, h, user)
  }
}
