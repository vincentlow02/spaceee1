# Unlimited admin testing

This is a historical account-testing procedure. The current exhibition candidate uses Guardian admission and operator-approved budgets. Follow the [integration and release report](architecture/EXHIBITION_INTEGRATION_V1.md) for exhibition validation.

The designated account is identified by Supabase Auth user ID `64b8330d-42bb-4f41-ab39-29e833394600`. The existing database budget exemption is checked against `auth.uid()` in the server-side quota function; the browser's email or a request parameter cannot grant the exemption. The exemption only removes Spaceee's application budget limits, not Qwen's own billing, quota or availability. The atomic exhibition reservation and generation-ID deduplication still apply.

Sign in with the existing email/password account through the workspace account menu. Each Generate action follows the ordinary direct Qwen pipeline and must persist its image and job status before the result is shown. Returning home after a completed result starts a fresh session and a new generation ID; there is no per-round approval. Signing out returns to the normal guest identity and budget policy.

On a timeout or network interruption, the UI checks the original ID. Returning home marks the old task abandoned and fences subsequent saved results before allowing the next reservation. This does not prove that Qwen stopped processing: a later generation can overlap a previous request and both may incur charges. If the abandonment request cannot reach the server, the old ID is retained for recovery.

The matching application version and the reservation/abandonment database changes must be present before testing. Server-side image persistence must be enabled and the Supabase service role and Qwen credentials configured. A QR link is a short-lived HTTPS link to the actual private Storage object; phone scanning requires internet access. See [exhibition recovery](EXHIBITION_GENERATION_RECOVERY.md) for database rollout and recovery details.

Offline tests and preview pages are not proof of live generation. Verify on the exhibition device with the signed-in account: select a space and three materials, generate once, verify the saved image, download and scan the QR on a phone, return home, and repeat. Keep the generation ID and error details if a real call fails; do not automatically resubmit an uncertain request.
