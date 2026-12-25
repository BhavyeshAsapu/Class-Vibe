/**
 * Express type augmentations for ClassVibe backend.
 *
 * @types/express v5 changed ParamsDictionary values to `string | string[]`.
 * Our route handlers always destructure named params (e.g. `req.params.chatId`)
 * which are always `string` at runtime — Express never produces string[] for
 * named route params. This augmentation restores the correct type.
 */
import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface ParamsDictionary {
    [key: string]: string;
  }
}
