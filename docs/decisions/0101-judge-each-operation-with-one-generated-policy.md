---
status: accepted
date: 2026-11-29
decision-makers: Brian Sheridan
---

# Judge each operation with one generated policy

## Context and Problem Statement

[ADRs 0092 to 0095](0093-add-requirements-down-the-hierarchy.md) say who may call an operation: one of several ways to sign in, each with its schemes and scopes, and every requirement. ASP.NET Core's policies cannot say "either", and merge the principals of every scheme tried. How is this generated ([issue 41](https://github.com/two4suited/Sheridan.Typespec.Aspnet/issues/41))?

## Considered Options

* One policy for each operation, with one generated requirement and handler
* ASP.NET Core's requirements, combined in several policies
* Check in each handler or action

## Decision Outcome

Chosen option: "One policy for each operation, with one generated requirement and handler", because the rules then run in ASP.NET Core's authorization, which answers 401 or 403 itself, and are written in one place.

* A policy is named `Spec.<namespace>.<group>.<operation>`, leaving out a part that repeats the one before it, and numbered if that is taken. It names every scheme of the operation.
* Names starting with `Spec.` are reserved: the spec cannot name one with `@requiresPolicy`, and the app does not start when a policy of the host has taken the place of a generated one.
* The handler asks each scheme who signed in, so that the scopes of a way are read from that scheme alone.
* Roles, claims, `@requiresScope` and named policies are asked of the user ASP.NET Core builds, which holds the identities of every scheme that signed the caller in.
* A named policy is one the host declares. It is asked for a decision of the user, and the app does not start without it, or when it names authentication schemes, which would be passed over.
* A claim type is compared without case, as ASP.NET Core compares it; claim values, roles and scopes with it.
* Scopes are the space-separated values of `scope`, `scp` and the claim ASP.NET Core renames `scp` to.

### Consequences

* Good, because policies can be tried and tested by name.
* Bad, because a caller who sends two credentials has the roles of both, as ASP.NET Core does for any policy with several schemes.
* Bad, because roles and claim types are those the handler gives: JWT bearer renames some claims unless told not to.

## Pros and Cons of the Options

### ASP.NET Core's requirements, combined in several policies

* Good, because less is generated.
* Bad, because a choice between values or ways cannot be said.

### Check in each handler or action

* Good, because it is direct.
* Bad, because it bypasses ASP.NET Core's authorization and its answers.

## More Information

Proposed by the agent. The owner accepted it on 2026-11-29.
