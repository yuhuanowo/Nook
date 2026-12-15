import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();

export const {
  signIn,
  signOut,
  signUp,
  useSession,
  linkSocial,
  listAccounts,
  unlinkAccount,
  updateUser,
  deleteUser,
  listSessions,
  revokeOtherSessions,
  changePassword,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
} = authClient;
