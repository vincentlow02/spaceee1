# Exhibition connection administration

The control owner must be signed in, and connection-code issuance additionally requires a short-lived admin session. Normal session state updates, display pairing, polling, and reconnects do not require this admin password. Closing or locking the admin panel revokes the current admin cookie and server-side token; the session otherwise expires after 15 minutes. Five password attempts are allowed per 15-minute window per owner, enforced atomically in PostgreSQL across server instances. If the table, function, or password hash is unavailable, unlocking and code issuance fail closed.

Before using this feature on an existing deployment:

1. Review and apply `supabase/migrations/202611200002_exhibition_admin_security.sql` to the intended Supabase project. It creates only the admin-security table and rate-limit function, denies client roles, and requires the service role. Apply it to an isolated/staging project first.
2. Configure `SPACEEE_ADMIN_PASSWORD_HASH` as a **server-only** environment variable in the target deployment. Do not use a `NEXT_PUBLIC_` variable. Generate the value locally without putting the password into shell history. In PowerShell:

   ```powershell
   $secret = Read-Host 'Admin password (12+ characters)' -AsSecureString
   $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
   try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) | node scripts/hash-exhibition-admin-password.mjs }
   finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); Remove-Variable secret,bstr }
   ```

   Store only the resulting hash in the deployment's server environment; do not paste the password into chat or source control. Changing the hash invalidates existing admin sessions. The hash is sensitive configuration, even though it is not the original password.
3. Deploy the matching application version. Verify a wrong password, rate limit, valid password, expired session, lock, owner-only code issuance, and ordinary display reconnection. Do not use a live paid generation for these checks.

Rollback: restore the preceding application version first. Preserve the security table until the rollback is verified; if it is no longer needed, remove the function and table only under an explicitly reviewed database change. Restoring the preceding version removes password protection from its existing owner-only code-issuance endpoint.

Deployment note (2026-11-20): the `202611200002` SQL was applied manually in the Spaceee project SQL Editor and its table, function, RLS and client-role restrictions were checked. SQL Editor execution does not automatically register the version in Supabase CLI migration history. Reconcile migration history before any future automated migration push; do not rerun the non-idempotent SQL blindly.
