// citizenblog://join/<key> opens the join step with the key filled in.
// Anything else lands on the home screen, which redirects by onboarding state.
export function redirectSystemPath({ path }: { path: string }) {
  const key = path.match(/join\/([0-9a-f]{64})/i)?.[1]
  return key ? `/onboarding/join?key=${key}` : '/'
}
