export async function authenticateWithPassword(auth, { email, password, signup, redirectTo }) {
  return signup
    ? auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } })
    : auth.signInWithPassword({ email, password });
}
