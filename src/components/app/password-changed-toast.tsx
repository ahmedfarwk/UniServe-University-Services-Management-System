import { ConfirmationToast } from "./confirmation-toast";

/** Shown on the role's home page after a password change (the action adds ?passwordChanged=1). */
export function PasswordChangedToast() {
  return (
    <ConfirmationToast title="Your password has been changed." param="passwordChanged">
      Any other devices signed in to your account have been signed out.
    </ConfirmationToast>
  );
}
