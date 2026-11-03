// citizenblog://join/<key> is handled by the home screen, which reads the URL
// itself. Keep the router on the home screen instead of looking for /join.
export function redirectSystemPath() {
  return '/'
}
