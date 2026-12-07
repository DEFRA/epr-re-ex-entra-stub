import { SignJWT } from 'jose'
import { randomUUID } from 'node:crypto'
import { privateKey, publicJWK } from './keys.js'
import { oidcConfig } from './oidc-config.js'

const signToken = async (claims, clientId) =>
  await new SignJWT(claims)
    .setProtectedHeader({
      alg: 'RS256',
      typ: 'JWT',
      kid: publicJWK.kid
    })
    .setIssuedAt()
    .setIssuer(oidcConfig.issuer)
    .setAudience(clientId)
    .setExpirationTime('1h')
    .sign(privateKey)

export const createToken = async ({ user, clientId, scope }) =>
  await signToken(
    {
      scope,
      sub: user.id,
      oid: user.id,
      name: user.name,
      preferred_username: user.username,
      roles: user.roles,
      nonce: randomUUID()
    },
    clientId
  )

/**
 * The ID token Entra ID returns for the `openid` scope, carrying the nonce
 * the client sent to the authorize endpoint, if any.
 */
export const createIdToken = async ({ user, clientId, nonce }) =>
  await signToken(
    {
      sub: user.id,
      oid: user.id,
      name: user.name,
      preferred_username: user.username,
      ...(nonce && { nonce })
    },
    clientId
  )
