/** An error that shows only its message. Nx prints a stack only with --verbose and otherwise adds
 * a "Pass --verbose" line under an error that has one, which says nothing about a flag the user
 * left out. Bugs keep their stack: use this only for the user's input or a reported failure. */
export function messageOnlyError(message: string): Error {
  const error = new Error(message);
  error.stack = '';
  return error;
}
