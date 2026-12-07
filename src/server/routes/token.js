import Boom from '@hapi/boom'
import { createHash } from 'node:crypto'
import { authCodes } from '../common/auth-codes.js'
import { clients } from '../common/clients.js'
import { createIdToken, createToken } from '../common/create-token.js'

/**
 * PKCE: the S256 challenge sent to the authorize endpoint must be the hash of
 * the verifier sent here. A code issued without a challenge needs no verifier.
 */
const passesPkce = (codeChallenge, codeVerifier) =>
  !codeChallenge ||
  (typeof codeVerifier === 'string' &&
    createHash('sha256').update(codeVerifier).digest('base64url') ===
      codeChallenge)

export const token = {
  method: /** @type {const} */ ('POST'),
  path: '/token',
  async handler(request) {
    const {
      code,
      grant_type: grantType,
      client_id: clientId,
      client_secret: clientSecret
    } = request.payload

    const client = clients.find((c) => c.id === clientId)

    if (!client) {
      throw Boom.badRequest('Invalid client_id')
    }

    if (client.secret !== clientSecret) {
      throw Boom.unauthorized('Invalid client_secret')
    }

    if (grantType !== 'authorization_code') {
      throw Boom.badRequest('Unsupported grant_type')
    }

    const authCode = authCodes[code]

    if (!authCode) {
      throw Boom.unauthorized('Invalid or expired authorization code')
    }

    if (authCode.clientId !== clientId) {
      throw Boom.unauthorized('Client ID mismatch')
    }

    if (!passesPkce(authCode.codeChallenge, request.payload.code_verifier)) {
      throw Boom.badRequest('Invalid code_verifier')
    }

    const { user } = authCode

    const token = await createToken({
      user,
      clientId,
      scope: authCode.scope
    })

    delete authCodes[code]

    return {
      access_token: token,
      id_token: await createIdToken({ user, clientId, nonce: authCode.nonce }),
      token_type: 'Bearer',
      expires_in: 3600
    }
  }
}
