# Documentation

Choose a guide by role. Current guides describe the shipped runtime; historical discovery reports are dated evidence, not current operating instructions.

## Operators

| Guide | Use it for |
| --- | --- |
| [HTTP deployment](http.md) | Docker, private proxy, bootstrap |
| [Configuration reference](configuration.md) | All runtime settings and defaults |
| [Account setup](setup.md) | Login, credential storage, recovery |
| [Security model](security.md) | Trust boundaries, privileges and limitations |
| [Operations](operations.md) | Health, upgrades, rollback and incidents |
| [Release readiness](release-readiness.md) | Verified scope and release checklist |

## Client integrators

| Guide | Use it for |
| --- | --- |
| [Client integration](clients.md) | MCPHub, HTTP sessions, stdio, examples |
| [Tool reference](tools-reference.md) | Inputs, outputs, errors |
| [Cart operations](cart-operations.md) | Confirmation, reconciliation, duplicate handling |
| [Consumer acceptance](consumer-acceptance.md) | Read-only grocery fixture and live walk |

## Contributors

[Architecture](architecture.md) · [Testing](testing.md) · [Contributing](../CONTRIBUTING.md) · [Changelog](../CHANGELOG.md)

## Historical evidence

- [Authentication lifecycle discovery](auth-lifecycle-contract.md) — upstream login and refresh research; refresh is not implemented.
- [Cart write contract discovery](cart-write-contract.md) — static GraphQL evidence and original verification gates.
- [MCP audit](mcp-audit.md) — original stdio interoperability work.

Use the release readiness page for later live observations; do not treat historical "not verified" statements as newer results. No evidence document authorizes a live mutation.
