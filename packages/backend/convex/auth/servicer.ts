/**
 * E-mail sign-in for the servicer app. Identical to the other apps' modules except
 * that e-mailed links land on this app's own origin — see lib/authSetup.ts.
 */
import { emailMethodsFor } from "../lib/authSetup";

export const {
  signUpWithEmailPassword,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword,
  changePassword,
  startPasswordRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
  startChangeEmail,
  completeChangeEmail,
  sendEmailMagicLink,
  signInWithEmailMagicLink,
} = emailMethodsFor("servicer");
