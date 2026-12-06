---
status: accepted
date: 2026-12-06
decision-makers: Brian Sheridan
---

# Judge other HTTP authentication schemes with a validator

## Context and Problem Statement

An HTTP scheme other than Bearer and Basic, such as `SharedAccessKey`, was refused as `unsupported-authentication`, so the `authentication/http/custom` conformance spec could not be generated ([issue 239](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/239)). Leaving the scheme out would ask less of a caller than the spec does ([issue 40](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/40)). How is such a scheme judged, when only the application knows what its credentials mean?

## Considered Options

* Keep refusing every other HTTP scheme
* Accept the scheme and sign in whoever names it
* A validator for each scheme, handed the credentials as sent ([0099](0099-judge-keys-and-passwords-with-a-validator-per-scheme.md))

## Decision Outcome

Chosen option: "A validator for each scheme, handed the credentials as sent", because it asks the application, refuses by default and follows what API keys and Basic already do.

* `I<Scheme>Validator.ValidateAsync(string credentials, CancellationToken)` receives what follows the scheme's name in `Authorization`, unparsed. It returns a `ClaimsPrincipal` with an authentication type, or `null` to refuse.
* The scheme's name is matched without case, and a request without it signs nobody in. More than one `Authorization` header naming it, or empty credentials, is refused.
* The stub of a new host returns `null`, and the app does not start until the validator is registered.
* A challenge answers `401` with `WWW-Authenticate: <scheme>`.
* The scheme reads `Authorization`, so requiring it together with Bearer or Basic is still `unsupported-authentication`. The message now names only that case.

### Consequences

* Good, because nothing is accepted by default, and the spec's scheme is no longer silently dropped.
* Good, because `authentication/http/custom` generates. Its `invalid` scenario fails as the API key one does, as the stub answers `401` rather than the spec's `403` body.
* Bad, because the application parses the credentials, compares them safely and limits attempts.
* Bad, because the validator cannot tell schemes apart by anything but the name of the scheme in the spec.

## Pros and Cons of the Options

### Keep refusing every other HTTP scheme

* Good, because there is nothing to get wrong.
* Bad, because a spec with such a scheme cannot be generated at all.

### Accept the scheme and sign in whoever names it

* Good, because it needs no validator.
* Bad, because it lets anyone in.

## More Information

Proposed by the agent. The owner asked to work on the 1.4 issues on 2026-12-06.
