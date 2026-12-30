# epr-re-ex-entra-stub

Entra ID stub service providing OAuth 2.0/OIDC endpoints for RE EX EPR testing and development.

Based on [fg-entra-stub-frontend](https://github.com/DEFRA/fg-entra-stub-frontend) with some changes to support RE EX EPR.

- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Available Endpoints](available-endpoints)
- [Docker](#docker)
- [License](#license)

## Requirements

- nvm
- [Node.js](http://nodejs.org/)

## Quick Start

Use supported version of Node:

```
nvm use
```

Install dependencies:

```bash
npm install
```

Run:

```bash
npm run dev
```

## Clients and Users

Clients and users are defined in the codebase:

- [src/server/common/clients.js](src/server/common/clients.js)
- [src/server/common/users.js](src/server/common/users.js)

## Public / Private Keys

Keys used to sign and verify tokens are defined in the codebase:

- [src/server/common/keys.js](src/server/common/keys.js)

## Endpoints

- `GET/POST /authorize` - OAuth 2.0 authorization endpoint
- `POST /token` - Token exchange endpoint
- `GET /jwks` - JSON Web Key Set endpoint
- `POST /sign` - Token signing endpoint
- `GET /.well-known/openid-configuration` - OIDC discovery endpoint
- `GET /v2.0/.well-known/openid-configuration` - the same discovery document, at the path Entra ID uses
- `GET /{clientId}/logout` - sign-out endpoint
- `GET /oauth2/v2.0/logout` - sign-out endpoint without a client id, at the path Entra ID uses

## Environment variables (For Docker tests)

```
STUB_EXTERNAL_URL = URL that is used to redirect to the Stub UI
STUB_INTERNAL_URL = URL that is used by calling service directly (via backend / HTTP calls)
CALLBACK_BASE_URL = Base URL for the callback (i.e. the calling service)
CALLBACK_EPR_URL = Base URL of the EPR frontend or regulator login PoC (default http://localhost:3000)
```

Override them as needed (e.g. Docker, or in environments).

## Generate a token

```sh
curl -H 'Content-Type: application/json' -d '{"clientId":"clientId","username":"ea@test.gov.uk"}' http://localhost:3010/sign
```

## Docker

### Development

```bash
docker build --target development --tag epr-re-ex-entra-stub:dev .
docker run -p 3010:3010 epr-re-ex-entra-stub:dev
```

### Production

```bash
docker build --tag epr-re-ex-entra-stub .
docker run -p 3010:3010 epr-re-ex-entra-stub
```

### With Docker Compose

```bash
docker compose up --build -d
```

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
