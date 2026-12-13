/**
 * The message of `ServerFunctionError`. It lives in a module of its own, without imports, so the
 * browser reporter can tell that error from others without pulling in server code.
 */
export const SERVER_FUNCTION_ERROR_MESSAGE = 'The server could not complete the request.';
