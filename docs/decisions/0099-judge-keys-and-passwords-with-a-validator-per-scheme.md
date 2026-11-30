---
status: superseded in part by [0140](0140-refuse-cross-site-requests-to-forms-and-cookie-keys.md)
date: 2026-11-28
decision-makers: Brian Sheridan
---

# Judge keys and passwords with a validator for each scheme

## Context and Problem Statement

Only the application knows which API keys and passwords are right ([issue 39](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/39)). What does the generated handler call, and what does a new host start with?

## Considered Options

* An interface for each scheme, returning a principal or null
* One interface for all schemes, told the scheme's name
* ASP.NET Core events on the handler's options

## Decision Outcome

Chosen option: "An interface for each scheme, returning a principal or null", because the compiler then asks for each scheme to be handled, and it is registered and stubbed as services are.

* `I<Scheme>Validator` takes the key, or the user name and password, and returns a `ClaimsPrincipal`, or `null` to refuse. A principal that is not authenticated is refused.
* A new host's stub returns `null`, so every credential is refused until it is written.
* The app does not start until each validator is registered.
* A request with the key more than once, in a header, the query or cookies, is refused, as is more than one `Authorization` header holding Basic credentials. A request without them signs nobody in.
* Schemes are told apart by name alone. Two with names too alike, or one name with two meanings, are an error, so that no validator passes to another scheme when the spec is reordered.

### Consequences

* Good, because nothing is accepted by default.
* Bad, because an existing host must add a registration line when the spec gains such a scheme.
* Bad, because comparing secrets safely and limiting attempts are left to the application.
* Bad, because a key in a query is often logged, Basic sends the password with every request, and a browser sends a cookie from other sites too. The application has to require HTTPS and protect cookie keys against cross-site requests.
* Bad, because a spec with two unnamed schemes of one kind has to name them.

## Pros and Cons of the Options

### One interface for all schemes, told the scheme's name

* Good, because there is less to register.
* Bad, because a new scheme would go unnoticed.

### ASP.NET Core events on the handler's options

* Good, because it is how some framework handlers are extended.
* Bad, because it is wired in `Program.cs`, which is not rewritten, and nothing fails when it is missing.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
