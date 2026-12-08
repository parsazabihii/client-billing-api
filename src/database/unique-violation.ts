export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const code = 'code' in error ? String(error.code) : '';
  const message = 'message' in error ? String(error.message) : '';
  const driverError = 'driverError' in error ? error.driverError : undefined;

  return (
    code === '23505' ||
    code.startsWith('SQLITE_CONSTRAINT') ||
    message.includes('UNIQUE') ||
    (driverError !== error && isUniqueViolation(driverError))
  );
}
