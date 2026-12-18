"use client";
import { unstable_rethrow } from "next/navigation";
import type { ActionResult } from "./actions";
import { saveAnswered, saveFingerprint, saveKeyFor, saveUnanswered } from "./save-key-client";
import { SAVE_KEY_MARK } from "./save-key-mark";

/**
 * One key per save (rule #67/#85). ALWAYS call a Server Action that saves through send():
 *     run(() => send(saveCustomer, id, fd))          instead of     run(() => saveCustomer(id, fd))
 * send() calls the action itself and gives the save a key of its own; the server saves the same key only once
 * (keyedAction and runAction, src/lib/save-key.ts and src/lib/actions.ts).
 *
 * When no answer arrives (connection lost) the key is kept, so tapping again does not save a second time
 * (src/lib/save-key-client.ts).
 * Guard: scripts/check-save-key.mjs (npm run lint) fails on a saving action that is called without send().
 */
let noAnswerText: string | null = null;
/** The words for "no answer arrived", in the person's language (set once by <SaveTexts /> in the app's frame). */
export function setNoAnswerText(text: string) {
  noAnswerText = text;
}

/**
 * Call a Server Action that saves, with a key of its own.
 * No answer arrived (connection lost): the screen gets a refused save with the "no internet connection" message,
 * so it stays as it is with everything typed, and the person can tap again. The key is kept for that second tap.
 */
export async function send<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>, ...args: A): Promise<ActionResult<T>> {
  const print = saveFingerprint(args);
  const key = saveKeyFor(print);
  let answer: ActionResult<T>;
  try {
    // the action itself is called, as always; the key rides along as one extra last value (keyedAction takes it off)
    answer = await (action as unknown as (...all: unknown[]) => Promise<ActionResult<T>>)(...args, { [SAVE_KEY_MARK]: key });
  } catch (e) {
    saveUnanswered(print);
    unstable_rethrow(e);                                        // the framework's own signals go on as before
    if (!(e instanceof TypeError) || !noAnswerText) throw e;    // only "the request did not get through"
    console.error(e);
    return { ok: false, error: noAnswerText };
  }
  saveAnswered(print);
  return answer;
}
