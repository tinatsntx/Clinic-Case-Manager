# PostgreSQL transport

Production pools require TCP with TLS and certificate and hostname verification.
This applies to the main store, optional CaseProof/improvement stores, startup
migrations, migration CLI, seed/admin callers and the concurrency rehearsal.
The application uses its effective `nodeEnv`, including injected configuration.

`DATABASE_URL` may omit SSL parameters: production enables verified TLS by
default. `sslmode=require`, `verify-ca` and `verify-full` remain accepted, with
full verification enforced. Explicit verification opt-outs, duplicate unsafe
SSL modes, libpq compatibility opt-ins, Unix sockets and implicit hosts fail
before a pool is created. Custom `sslrootcert`, `sslcert` and `sslkey` material
is preserved. Configure a trusted CA when the server uses a private CA; do not
disable certificate verification. Errors omit connection strings and paths.

Development, test and explicitly admitted synthetic staging keep their existing
transport behavior, including isolated Docker PostgreSQL. This source change
does not establish the currently deployed database's TLS posture. Verify the
provider endpoint, certificate chain and negotiated transport before rollout;
no database or network setting is changed by this patch.
